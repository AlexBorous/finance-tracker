package com.localfinance.tracker

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.localfinance.tracker.ui.FinanceTheme
import com.localfinance.tracker.ui.screens.SummaryScreen
import com.localfinance.shared.model.Dashboard
import com.localfinance.shared.model.NotificationSchedule
import com.localfinance.shared.model.TaxSummary
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SummaryScreenTest {
    @get:Rule val compose = createComposeRule()
    private val dashboard = Dashboard(1,"2026-11-12T07:30:00Z",2026,
        TaxSummary(null,null,null,null,1000,12500,35,0),emptyList(),NotificationSchedule(22,8,"Europe/Athens"),emptyList())
    @Test fun unknownTaxNeverLooksLikeZero() {
        compose.setContent { FinanceTheme { SummaryScreen(FinanceUiState(signedIn=true,dashboard=dashboard),{},{},{}) } }
        compose.onNodeWithText("What might I still owe?").assertIsDisplayed()
        compose.onAllNodesWithText("Not confirmed").onFirst().assertIsDisplayed()
        compose.onAllNodes(hasText("0,00",substring=true)).assertCountEquals(0)
    }
    @Test fun offlineViewShowsStalenessAndRetry() {
        compose.setContent { FinanceTheme { SummaryScreen(FinanceUiState(signedIn=true,dashboard=dashboard,error="Could not connect."),{},{},{}) } }
        compose.onNodeWithText("Showing the last fetched data. Figures may have changed.").assertIsDisplayed()
        compose.onNodeWithText("Try again").assertHasClickAction()
    }
}
