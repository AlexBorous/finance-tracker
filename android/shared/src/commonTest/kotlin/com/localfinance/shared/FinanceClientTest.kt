package com.localfinance.shared

import com.localfinance.shared.data.FinanceApi
import com.localfinance.shared.data.financeHttpClient
import com.localfinance.shared.domain.*
import com.localfinance.shared.model.NotificationSchedule
import io.ktor.client.engine.mock.*
import io.ktor.http.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.test.runTest
import kotlin.test.*

class FinanceClientTest {
    private class MemorySessions(var session: DeviceSession? = DeviceSession("old-token", "phone", "2027-01-01T00:00:00Z")) : SessionStore {
        override fun read() = session
        override fun save(session: DeviceSession) { this.session = session }
        override fun clearIfMatches(accessToken: String) { if (session?.accessToken == accessToken) session = null }
    }
    private suspend fun withApi(handler: MockRequestHandler, test: suspend (FinanceApi) -> Unit) {
        val client = financeHttpClient(MockEngine(handler))
        try { test(FinanceApi(client, "https://finance.example")) } finally { client.close() }
    }
    @Test fun preservesNullAndIntegerMoneyAndUnknownFields() = runTest {
        withApi({ request ->
            assertEquals("Bearer phone-token", request.headers[HttpHeaders.Authorization])
            assertEquals("finance.example", request.url.host)
            respond(DASHBOARD, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }) { api ->
            val data = api.dashboard("phone-token")
            assertNull(data.tax.total)
            assertEquals(0L, data.tax.receiptCharge)
            assertEquals(9_007_199_254_740_990L, data.transactions.single().amountCents)
            assertEquals("Αγορά", data.transactions.single().description)
        }
    }
    @Test fun encodesPaginationAndFiltersWithoutChangingOrigin() = runTest {
        withApi({ request ->
            assertEquals("a+b/c=", request.url.parameters["cursor"])
            assertEquals("Αγορά 100%", request.url.parameters["q"])
            assertEquals("business", request.url.parameters["scope"])
            assertEquals("/api/mobile/transactions", request.url.encodedPath)
            respond("""{"version":1,"transactions":[],"nextCursor":null}""", headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }) { assertNull(it.transactions("token", "a+b/c=", "Αγορά 100%", "business").nextCursor) }
    }
    @Test fun rejectsRedirectsInsteadOfForwardingCredentials() = runTest {
        var calls = 0
        withApi({ calls++; respond("", HttpStatusCode.Found, headersOf(HttpHeaders.Location, "https://other.example")) }) { api ->
            assertFailsWith<FinanceFailure.Incompatible> { api.dashboard("secret") }
        }
        assertEquals(1, calls)
    }
    @Test fun rejectsHtmlAndUnknownContractVersions() = runTest {
        withApi({ respond("<html>Login</html>", headers = headersOf(HttpHeaders.ContentType, "text/html")) }) {
            assertFailsWith<FinanceFailure.Incompatible> { it.dashboard("token") }
        }
        withApi({ respond(DASHBOARD.replace("\"version\":1", "\"version\":2"), headers = headersOf(HttpHeaders.ContentType, "application/json")) }) {
            assertFailsWith<FinanceFailure.Incompatible> { it.dashboard("token") }
        }
    }
    @Test fun rejectsOversizedPayloads() = runTest {
        withApi({ respond("x".repeat(1_048_577), headers = headersOf(HttpHeaders.ContentType, "application/json")) }) {
            assertFailsWith<FinanceFailure.Incompatible> { it.dashboard("token") }
        }
    }
    @Test fun unauthorisedRequestsClearOnlyTheirOwnSession() = runTest {
        val sessions = MemorySessions()
        withApi({ respond("", HttpStatusCode.Unauthorized) }) {
            assertFailsWith<FinanceFailure.Unauthorized> { RemoteFinanceRepository(it, sessions).dashboard() }
            assertNull(sessions.read())
        }
        sessions.save(DeviceSession("old-token", "phone", "2027-01-01T00:00:00Z"))
        withApi({
            sessions.save(DeviceSession("new-token", "phone", "2027-01-01T00:00:00Z"))
            respond("", HttpStatusCode.Unauthorized)
        }) {
            assertFailsWith<FinanceFailure.Unauthorized> { RemoteFinanceRepository(it, sessions).dashboard() }
            assertEquals("new-token", sessions.read()?.accessToken)
        }
    }
    @Test fun cancellationNeverSignsTheUserOut() = runTest {
        val sessions = MemorySessions()
        withApi({ throw CancellationException("Cancelled test request") }) {
            assertFailsWith<CancellationException> { RemoteFinanceRepository(it, sessions).dashboard() }
            assertNotNull(sessions.read())
        }
    }
    @Test fun signOutClearsLocalCredentialsEvenWhenServerUnavailable() = runTest {
        val sessions = MemorySessions()
        withApi({ request ->
            assertEquals(HttpMethod.Delete, request.method)
            respond("", HttpStatusCode.ServiceUnavailable)
        }) {
            assertFalse(RemoteFinanceRepository(it, sessions).signOut())
            assertNull(sessions.read())
        }
    }
    @Test fun tokenExchangeNeverSendsExistingBearer() = runTest {
        withApi({ request ->
            assertEquals(HttpMethod.Post, request.method)
            assertNull(request.headers[HttpHeaders.Authorization])
            respond("""{"version":1,"accessToken":"${"t".repeat(43)}","deviceId":"phone","expiresAt":"2027-01-01T00:00:00Z","tokenType":"Bearer"}""", headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }) {
            assertEquals("phone", it.exchange("code", "verifier").deviceId)
        }
    }
    @Test fun quietHoursHandleMidnightAndDisabledWindows() {
        val overnight = NotificationSchedule(22, 8, "Europe/Athens")
        assertTrue(overnight.isQuiet(23)); assertTrue(overnight.isQuiet(7)); assertFalse(overnight.isQuiet(8)); assertFalse(overnight.isQuiet(12))
        val daytime = NotificationSchedule(9, 17, "Europe/Athens")
        assertTrue(daytime.isQuiet(9)); assertFalse(daytime.isQuiet(17))
        assertFalse(NotificationSchedule(8, 8, "Europe/Athens").isQuiet(8))
    }
    @Test fun nativeWriteUsesFixedOriginRevisionAndNoNullCategory() = runTest {
        withApi({ request ->
            assertEquals("/api/mobile/transaction",request.url.encodedPath)
            assertEquals(HttpMethod.Patch,request.method)
            assertEquals("Bearer token",request.headers[HttpHeaders.Authorization])
            val body=(request.body as io.ktor.http.content.TextContent).text
            assertTrue(body.contains("\"revision\":7"));assertFalse(body.contains("\"category\":null"))
            respond("""{"version":1,"revision":8}""",headers=headersOf(HttpHeaders.ContentType,"application/json"))
        }){it.editTransaction("token",com.localfinance.shared.model.TransactionUpdate(1,7,note="Note"))}
    }
    @Test fun unknownTaxReserveIsSentAsExplicitNull() = runTest {
        withApi({request->
            val body=(request.body as io.ktor.http.content.TextContent).text
            assertTrue(body.contains("\"taxReserveCents\":null"));assertTrue(body.contains("\"kind\":\"cash\""))
            respond("""{"version":1,"ok":true}""",headers=headersOf(HttpHeaders.ContentType,"application/json"))
        }){it.saveCash("token",com.localfinance.shared.model.CashUpdate(null,0,"Unconfirmed"))}
    }
    @Test fun recurringConfirmationSendsItsActionKind() = runTest {
        withApi({request->
            val body=(request.body as io.ktor.http.content.TextContent).text
            assertTrue(body.contains("\"kind\":\"recurring\""));assertTrue(body.contains("\"active\":1"))
            respond("""{"version":1,"ok":true}""",headers=headersOf(HttpHeaders.ContentType,"application/json"))
        }){it.saveRecurring("token",com.localfinance.shared.model.RecurringUpdate("id","account","merchant","Bill",100,"2026-12-01",1))}
    }
    @Test fun conflictingEditPreservesSession() = runTest {
        val sessions=MemorySessions()
        withApi({respond("{}",HttpStatusCode.Conflict,headersOf(HttpHeaders.ContentType,"application/json"))}){
            assertFailsWith<FinanceFailure.Conflict>{RemoteFinanceRepository(it,sessions).editTransaction(com.localfinance.shared.model.TransactionUpdate(1,0,note="Keep this"))}
            assertNotNull(sessions.read())
        }
    }
    @Test fun receiptUploadIsRawBoundedAndLinkedToOneTransaction() = runTest {
        withApi({request->
            assertEquals("/api/mobile/receipts",request.url.encodedPath)
            assertEquals("12",request.url.parameters["transactionId"])
            assertEquals("Bearer token",request.headers[HttpHeaders.Authorization])
            assertNotNull(request.headers["X-File-Name"])
            respond("""{"version":1,"receipt":{"id":"r","transactionId":12,"filename":"Receipt.pdf","contentType":"application/pdf","size":8,"createdAt":"2026-11-13"}}""",headers=headersOf(HttpHeaders.ContentType,"application/json"))
        }){assertEquals(12L,it.uploadReceipt("token","%PDF-1.7".encodeToByteArray(),"Receipt.pdf",12).receipt.transactionId);assertFailsWith<IllegalArgumentException>{it.uploadReceipt("token",ByteArray(8*1024*1024+1),"big.pdf",null)}}
    }
    companion object {
        private val DASHBOARD = """{"version":1,"generatedAt":"2026-11-12T07:30:00Z","year":2026,"tax":{"total":null,"incomeAdditional":12500,"vatRemaining":null,"receiptCharge":0,"recordedVatDifference":1000,"recordedProfit":123456,"age":35,"children":0},"alerts":[],"notifications":{"quietStart":22,"quietEnd":8,"timeZone":"Europe/Athens"},"transactions":[{"id":1,"date":"2026-11-11","description":"Αγορά","amount_cents":9007199254740990,"currency":"EUR","scope":"business"}],"futureField":true}"""
    }
}
