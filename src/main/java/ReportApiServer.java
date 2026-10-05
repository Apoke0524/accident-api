import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.Map;

public class ReportApiServer {
    public static class ReportHandler implements HttpHandler {
        private static final int MAX_BODY_BYTES = 5 * 1024 * 1024;
        private final ReportDatabaseService database;

        public ReportHandler() { this(new ReportDatabaseService()); }

        ReportHandler(ReportDatabaseService database) { this.database = database; }

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
            exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type, Authorization");
            try {
                String method = exchange.getRequestMethod();
                if ("OPTIONS".equals(method)) {
                    exchange.sendResponseHeaders(204, -1);
                } else if ("POST".equals(method)) {
                    byte[] bytes = exchange.getRequestBody().readNBytes(MAX_BODY_BYTES + 1);
                    if (bytes.length > MAX_BODY_BYTES) {
                        ApiResponses.error(exchange, 413, "report_too_large");
                        return;
                    }
                    JsonObject body = ApiResponses.JSON.fromJson(new String(bytes, StandardCharsets.UTF_8), JsonObject.class);
                    if (body == null) throw new IllegalArgumentException("Missing JSON body");
                    String type = text(body, "type", "").trim();
                    if (type.isEmpty()) throw new IllegalArgumentException("Missing type");
                    double lat = coordinate(body, "latitude", 90);
                    double lng = coordinate(body, "longitude", 180);
                    int id = database.insertUserReport(type, text(body, "location", "自訂地點"),
                            text(body, "situation", "待確認"), text(body, "description", ""),
                            text(body, "imageUrl", ""), lat, lng);
                    ApiResponses.send(exchange, 200, Map.of("status", "success", "id", id));
                } else if ("DELETE".equals(method)) {
                    String path = exchange.getRequestURI().getPath();
                    if (!path.matches("/api/reports/[1-9][0-9]*")) throw new IllegalArgumentException("Invalid report ID");
                    int id = Integer.parseInt(path.substring(path.lastIndexOf('/') + 1));
                    if (database.delete(id)) ApiResponses.send(exchange, 200, Map.of("status", "deleted"));
                    else ApiResponses.error(exchange, 404, "report_not_found");
                } else if ("GET".equals(method)) {
                    String idValue = queryValue(exchange.getRequestURI().getRawQuery(), "id");
                    if (idValue == null) {
                        ApiResponses.send(exchange, 200, database.findAll());
                    } else {
                        int id = Integer.parseInt(idValue);
                        if (id <= 0) throw new IllegalArgumentException("Invalid report ID");
                        String image = database.findImage(id);
                        if (image == null) ApiResponses.error(exchange, 404, "report_not_found");
                        else ApiResponses.send(exchange, 200, Map.of("imageUrl", image));
                    }
                } else {
                    exchange.getResponseHeaders().set("Allow", "GET, POST, DELETE, OPTIONS");
                    ApiResponses.error(exchange, 405, "method_not_allowed");
                }
            } catch (SQLException e) {
                e.printStackTrace();
                ApiResponses.error(exchange, 503, "database_unavailable");
            } catch (JsonParseException | IllegalArgumentException | IllegalStateException e) {
                ApiResponses.error(exchange, 400, "invalid_report_request");
            } finally {
                exchange.close();
            }
        }

        private static String text(JsonObject body, String key, String fallback) {
            var value = body.get(key);
            if (value == null || value.isJsonNull()) return fallback;
            if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString()) throw new IllegalArgumentException("Expected text: " + key);
            return value.getAsString();
        }

        private static double coordinate(JsonObject body, String key, double limit) {
            var value = body.get(key);
            if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()) throw new IllegalArgumentException("Expected coordinate: " + key);
            double number = value.getAsDouble();
            if (!Double.isFinite(number) || Math.abs(number) > limit) throw new IllegalArgumentException("Invalid coordinate");
            return number;
        }

        private static String queryValue(String query, String key) {
            if (query == null) return null;
            for (String part : query.split("&")) {
                String[] pair = part.split("=", 2);
                if (URLDecoder.decode(pair[0], StandardCharsets.UTF_8).equals(key)) return pair.length == 2 ? URLDecoder.decode(pair[1], StandardCharsets.UTF_8) : "";
            }
            return null;
        }
    }
}
