import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.*;
import java.sql.SQLException;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class ApiIntegrationTest {
    HttpServer server;
    DatabaseConnectionFactory database;
    HttpClient client = HttpClient.newHttpClient();
    boolean databaseDown;

    @BeforeEach void start() throws Exception {
        database = TestDatabase.create();
        DatabaseConnectionFactory connections = () -> {
            if (databaseDown) throw new SQLException("Simulated database outage");
            return database.open();
        };
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/accidents", new AccidentService.AccidentHandler(connections));
        server.createContext("/api/reports", new ReportApiServer.ReportHandler(new ReportDatabaseService(connections)));
        server.start();
    }

    @AfterEach void stop() { server.stop(0); }

    HttpResponse<String> request(String method, String path, String body) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + server.getAddress().getPort() + path))
                .header("Content-Type", "application/json");
        builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    String report() {
        return ApiResponses.JSON.toJson(Map.of("type", "施工", "location", "測試路口", "situation", "緩慢通行",
                "description", "引號 \" 和反斜線 \\ 與換行\n<文字>", "latitude", -22.7,
                "longitude", 120.3, "imageUrl", "data:image/png;base64,aGVsbG8="));
    }

    @Test void reportRoundTripAndImmediateDeletion() throws Exception {
        var saved = request("POST", "/api/reports", report());
        assertEquals(200, saved.statusCode());
        int id = JsonParser.parseString(saved.body()).getAsJsonObject().get("id").getAsInt();
        var list = JsonParser.parseString(request("GET", "/api/reports", null).body()).getAsJsonArray();
        assertEquals(1, list.size());
        assertEquals(-22.7, list.get(0).getAsJsonObject().get("latitude").getAsDouble());
        assertEquals("引號 \" 和反斜線 \\ 與換行\n<文字>", list.get(0).getAsJsonObject().get("description").getAsString());
        assertEquals("data:image/png;base64,aGVsbG8=", JsonParser.parseString(request("GET", "/api/reports?unused=1&id=" + id, null).body()).getAsJsonObject().get("imageUrl").getAsString());
        try (var conn = database.open(); var sql = conn.createStatement(); var rows = sql.executeQuery("SELECT location_name, situation FROM user_reports WHERE id=" + id)) {
            assertTrue(rows.next());
            assertEquals("測試路口", rows.getString(1));
            assertEquals("緩慢通行", rows.getString(2));
        }
        assertEquals(200, request("DELETE", "/api/reports/" + id, null).statusCode());
        assertEquals(404, request("DELETE", "/api/reports/" + id, null).statusCode());
        assertEquals(404, request("GET", "/api/reports?id=" + id, null).statusCode());
        assertEquals(0, JsonParser.parseString(request("GET", "/api/reports", null).body()).getAsJsonArray().size());
    }

    @ParameterizedTest @ValueSource(strings = {"GET /api/accidents", "GET /api/reports", "GET /api/reports?id=1", "POST /api/reports", "DELETE /api/reports/1"})
    void outageNeverReturnsSuccess(String operation) throws Exception {
        databaseDown = true;
        String[] parts = operation.split(" ");
        var response = request(parts[0], parts[1], parts[0].equals("POST") ? report() : null);
        assertEquals(503, response.statusCode());
        assertEquals("database_unavailable", JsonParser.parseString(response.body()).getAsJsonObject().get("error").getAsString());
    }

    @Test void genuineEmptyAccidentListRemainsSuccessful() throws Exception {
        try (var conn = database.open(); var sql = conn.createStatement()) { sql.execute("DELETE FROM accident_data"); }
        var response = request("GET", "/api/accidents", null);
        assertEquals(200, response.statusCode());
        assertEquals("[]", response.body());
    }

    @ParameterizedTest @ValueSource(strings = {"null", "[]", "{broken}", "{\"type\":\"施工\",\"latitude\":91,\"longitude\":120}", "{\"type\":\"施工\",\"latitude\":\"22\",\"longitude\":120}"})
    void rejectsInvalidReportWithoutWriting(String body) throws Exception {
        assertEquals(400, request("POST", "/api/reports", body).statusCode());
        assertEquals("[]", request("GET", "/api/reports", null).body());
    }

    @Test void acceptsWhitespaceInJson() throws Exception {
        assertEquals(200, request("POST", "/api/reports", "{ \"type\": \"施工\", \"latitude\": 22.7, \"longitude\": 120.3 }").statusCode());
    }

    @Test void oversizedBodyIsRejected() throws Exception {
        assertEquals(413, request("POST", "/api/reports", "x".repeat(5 * 1024 * 1024 + 1)).statusCode());
    }

    @Test void preflightAndUnsupportedMethods() throws Exception {
        assertEquals(204, request("OPTIONS", "/api/reports", null).statusCode());
        assertEquals(204, request("OPTIONS", "/api/accidents", null).statusCode());
        assertEquals(405, request("PUT", "/api/reports", null).statusCode());
        assertEquals(405, request("POST", "/api/accidents", null).statusCode());
        assertEquals(400, request("DELETE", "/api/reports/invalid", null).statusCode());
    }
}
