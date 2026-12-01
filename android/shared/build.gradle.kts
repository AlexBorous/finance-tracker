import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.kmp)
    alias(libs.plugins.kotlin.serialization)
}

kotlin {
    android {
        namespace = "com.localfinance.shared"
        compileSdk = 37
        minSdk = 26
        withHostTest {}
        compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
    }
    jvm { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }
    iosArm64 { binaries.framework { baseName = "FinanceShared"; isStatic = true } }
    iosSimulatorArm64 { binaries.framework { baseName = "FinanceShared"; isStatic = true } }
    sourceSets {
        commonMain.dependencies {
            api(libs.coroutines.core)
            api(libs.ktor.core)
            implementation(libs.serialization.json)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
            implementation(libs.coroutines.test)
            implementation(libs.ktor.mock)
        }
        androidMain.dependencies { api(libs.ktor.okhttp) }
        iosMain.dependencies { api(libs.ktor.darwin) }
    }
}
