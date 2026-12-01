package com.localfinance.tracker

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.*
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.localfinance.tracker.ui.FinanceApp
import com.localfinance.tracker.ui.FinanceTheme

class MainActivity : ComponentActivity() {
    private lateinit var model: FinanceViewModel
    private var incomingReceipt by mutableStateOf<Uri?>(null)
    private var requestedScreen by mutableStateOf<String?>(null)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        enableEdgeToEdge()
        setContent { FinanceTheme { Box(Modifier.fillMaxSize(),contentAlignment = Alignment.Center) { CircularProgressIndicator() } } }
        lifecycleScope.launch {
            val container = withContext(Dispatchers.IO) { (application as FinanceApplication).container }
            model = ViewModelProvider(this@MainActivity, viewModelFactory { initializer { FinanceViewModel(container) } })[FinanceViewModel::class.java]
            handleIntent(intent)
            setContent {
                FinanceTheme {
                    val state by model.state.collectAsStateWithLifecycle()
                    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { model.setNotifications(it) }
                    FinanceApp(state, model, requestedScreen,
                        onSignIn = { model.beginSignIn(::openBrowser) },
                        onOpenWeb = { path -> if (path.startsWith('/') && !path.startsWith("//")) openBrowser(Uri.parse(FINANCE_ORIGIN + path)) },
                        onNotifications = { enabled ->
                            if (enabled && Build.VERSION.SDK_INT >= 33 && !FinanceAlertWorker.hasPermission(this@MainActivity)) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                            else model.setNotifications(enabled)
                        },incomingReceipt=incomingReceipt,onReceiptConsumed={incomingReceipt=null})
                }
            }
        }
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); if (::model.isInitialized) handleIntent(intent) }
    private fun handleIntent(intent: Intent) {
        requestedScreen = intent.getStringExtra("screen")
        if(intent.action==Intent.ACTION_SEND){
            val uri=if(Build.VERSION.SDK_INT>=33)intent.getParcelableExtra(Intent.EXTRA_STREAM,Uri::class.java) else @Suppress("DEPRECATION") (intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri)
            if(uri?.scheme=="content")incomingReceipt=uri
            intent.removeExtra(Intent.EXTRA_STREAM)
            return
        }
        intent.data?.let { model.completeSignIn(it); intent.data = null }
    }
    private fun openBrowser(uri: Uri) {
        try { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, uri) }
        catch (_: Exception) { Toast.makeText(this, "Install or enable a browser to continue.", Toast.LENGTH_LONG).show() }
    }
}
