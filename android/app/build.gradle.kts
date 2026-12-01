import org.jetbrains.kotlin.gradle.dsl.JvmTarget
plugins {
    alias(libs.plugins.android.app)
    alias(libs.plugins.kotlin.compose)
}
// The same git-ignored file the cloud deploy uses, so the app talks to this copy's own workspace.
val deployment = rootProject.file("../config/deployment.json").let { file ->
    require(file.exists()) { "config/deployment.json is missing. Copy config/deployment.example.json and fill it in." }
    @Suppress("UNCHECKED_CAST")
    groovy.json.JsonSlurper().parse(file) as Map<String, Any?>
}
fun deploymentValue(key: String, pattern: Regex): String {
    val value = deployment[key] as? String
    require(value != null && pattern.matches(value)) { "config/deployment.json: \"$key\" is missing or invalid." }
    return value
}
android {
    namespace = "com.localfinance.tracker"
    compileSdk = 37
    defaultConfig {
        applicationId = "com.localfinance.tracker"
        minSdk = 26
        targetSdk = 36
        versionCode = 3
        versionName = "0.3.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "FINANCE_ORIGIN", "\"${deploymentValue("origin", Regex("https://[a-z0-9.-]+"))}\"")
        buildConfigField("String", "OWNER_EMAIL", "\"${deploymentValue("ownerEmail", Regex("[^@\\s\"]+@[^@\\s\"]+\\.[^@\\s\"]+"))}\"")
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildTypes { release { isMinifyEnabled = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro") } }
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }
dependencies {
    implementation(project(":shared"))
    implementation(platform(libs.compose.bom))
    implementation(libs.activity.compose)
    implementation(libs.compose.material)
    implementation(libs.compose.preview)
    implementation(libs.lifecycle.viewmodel)
    implementation(libs.lifecycle.compose)
    implementation(libs.browser)
    implementation(libs.work)
    debugImplementation(libs.compose.tooling)
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    testImplementation(kotlin("test-junit"))
    testImplementation(libs.coroutines.test)
}
