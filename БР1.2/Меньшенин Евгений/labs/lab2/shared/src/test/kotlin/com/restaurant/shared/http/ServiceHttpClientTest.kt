package com.restaurant.shared.http

import com.sun.net.httpserver.HttpServer
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.runBlocking
import java.net.InetSocketAddress
import java.net.SocketTimeoutException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull

class ServiceHttpClientTest {
    @Test
    fun `missing resources remain distinct from failed dependencies`() {
        assertNull(ServiceResult.Failure(HttpStatusCode.NotFound, null, "missing").valueOrNotFound())
        assertFailsWith<DependencyUnavailableException> {
            ServiceResult.Failure(HttpStatusCode.ServiceUnavailable, null, "unavailable").valueOrNotFound()
        }
        assertFailsWith<DependencyUnavailableException> {
            ServiceResult.Error(SocketTimeoutException()).valueOrNotFound()
        }
        assertEquals("found", ServiceResult.Success("found").valueOrNotFound())
    }

    @Test
    fun `slow dependency succeeds only within the configured timeout`() = runBlocking {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/slow") { exchange ->
            Thread.sleep(200)
            runCatching {
                val body = "{\"status\":\"ok\"}".toByteArray()
                exchange.responseHeaders.add("Content-Type", "application/json")
                exchange.sendResponseHeaders(200, body.size.toLong())
                exchange.responseBody.use { it.write(body) }
            }
            exchange.close()
        }
        server.start()
        val short = ServiceHttpClient("test", timeoutMillis = 30)
        val patient = ServiceHttpClient("test", timeoutMillis = 3_000)
        try {
            val url = "http://127.0.0.1:${server.address.port}/slow"
            assertIs<ServiceResult.Error>(short.get<Map<String, String>>(url))
            assertEquals(mapOf("status" to "ok"), assertIs<ServiceResult.Success<Map<String, String>>>(patient.get<Map<String, String>>(url)).value)
        } finally {
            short.close()
            patient.close()
            server.stop(0)
        }
    }
}
