package com.localfinance.tracker.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.localfinance.tracker.BuildConfig
import com.localfinance.tracker.FinanceUiState
import com.localfinance.tracker.FinanceViewModel
import com.localfinance.tracker.ui.*
import com.localfinance.tracker.ui.components.*

@Composable
internal fun SignInScreen(state: FinanceUiState, onSignIn: () -> Unit, onWebsite: () -> Unit, modifier: Modifier) {
    Column(modifier.padding(horizontal = 24.dp, vertical = 32.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        Text("Your books,\nwithin reach.", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Medium)
        Text("Check your tax preparation, recent spending and the things that need attention.", style = MaterialTheme.typography.bodyLarge)
        HorizontalDivider()
        Text("Your private workspace", style = MaterialTheme.typography.titleMedium)
        Text("Sign in with ${BuildConfig.OWNER_EMAIL} in your browser, approve this phone, then return to Finance.")
        if (state.error != null) Text(state.error, color = MaterialTheme.colorScheme.error)
        if (state.notice != null) Text(state.notice)
        if (state.signingIn) { LinearProgressIndicator(Modifier.fillMaxWidth()); Text("Connecting securely…") }
        Button(onClick = onSignIn, enabled = !state.signingIn, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text("Sign in securely") }
        TextButton(onClick = onWebsite, modifier = Modifier.heightIn(min = 48.dp)) { Text("Open the website") }
        Text("Financial records stay in your cloud workspace. No bank credentials are stored on this phone.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
