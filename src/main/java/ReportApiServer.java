import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.io.OutputStream;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.sql.ResultSet;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;

public class ReportApiServer {

    private static final String dbUrl = "jdbc:postgresql://ep-raspy-mouse-aorx8kmf.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channelBinding=require";
    private static final String dbUser = "neondb_owner";
    private static final String dbPass = "npg_l0wOXjkovDe3";

    public static void main(String[] args) throws Exception {
        String portEnv = System.getenv("PORT");
        int port = (portEnv != null) ? Integer.parseInt(portEnv) : 5051;

        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        
        server.createContext("/api/reports", new ReportHandler());
        server.createContext("/api/get-reports", new GetReportsHandler());
        
        server.setExecutor(null);
        server.start();
        
        System.out.println("Java 後端伺服器已啟動！監聽 Port: " + port);
    }

    static class ReportHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "https://accident-api.vercel.app");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "POST, DELETE, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }

            if ("POST".equals(exchange.getRequestMethod())) {
                try {
                    InputStream is = exchange.getRequestBody();
                    String body = new String(is.readAllBytes());

                    String type = extractJsonValue(body, "\"type\":\"");
                    String desc = extractJsonValue(body, "\"description\":\"");
                    String imageUrl = extractJsonValue(body, "\"imageUrl\":\""); 
                    
                    double lat = Double.parseDouble(extractJsonValue(body, "\"latitude\":").replaceAll("[^0-9.]", ""));
                    double lng = Double.parseDouble(extractJsonValue(body, "\"longitude\":").replaceAll("[^0-9.]", ""));

                    ReportDatabaseService dbService = new ReportDatabaseService();
                    dbService.insertUserReport(type, "自訂地點", "待確認", desc, imageUrl, lat, lng);

                    String response = "{\"status\": \"success\"}";
                    exchange.sendResponseHeaders(200, response.getBytes().length);
                    OutputStream os = exchange.getResponseBody();
                    os.write(response.getBytes());
                    os.close();
                } catch (Exception e) {
                    e.printStackTrace();
                    exchange.sendResponseHeaders(500, -1);
                }
            }

            if ("DELETE".equals(exchange.getRequestMethod())) {
                try {
                    String path = exchange.getRequestURI().getPath();
                    String idStr = path.substring(path.lastIndexOf('/') + 1);
                    int id = Integer.parseInt(idStr);
                    
                    deleteFromNeon(id);

                    String response = "{\"status\": \"deleted\"}";
                    exchange.sendResponseHeaders(200, response.getBytes().length);
                    OutputStream os = exchange.getResponseBody();
                    os.write(response.getBytes());
                    os.close();
                } catch (Exception e) {
                    e.printStackTrace();
                    exchange.sendResponseHeaders(500, -1);
                }
            }
        }
    }

    static class GetReportsHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "https://accident-api.vercel.app");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }

            if ("GET".equals(exchange.getRequestMethod())) {
                try {
                    String jsonResponse = fetchAllFromNeon();
                    
                    byte[] responseBytes = jsonResponse.getBytes("UTF-8");
                    exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
                    exchange.sendResponseHeaders(200, responseBytes.length);
                    
                    OutputStream os = exchange.getResponseBody();
                    os.write(responseBytes);
                    os.close();
                } catch (Exception e) {
                    e.printStackTrace();
                    exchange.sendResponseHeaders(500, -1);
                }
            }
        }
    }

    private static void deleteFromNeon(int id) {
        String sql = "DELETE FROM user_reports WHERE id = ?"; 
        
        try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
             PreparedStatement pstmt = conn.prepareStatement(sql)) {
            
            pstmt.setInt(1, id);
            pstmt.executeUpdate();
            
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private static String fetchAllFromNeon() {
        StringBuilder json = new StringBuilder("[");
        String sql = "SELECT * FROM user_reports"; 
        
        try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
             PreparedStatement pstmt = conn.prepareStatement(sql);
             ResultSet rs = pstmt.executeQuery()) {
            
            boolean first = true;
            while (rs.next()) {
                if (!first) json.append(",");
                
                json.append("{");
                json.append("\"id\":").append(rs.getInt("id")).append(","); 
                json.append("\"type\":\"").append(rs.getString("accident_type")).append("\",");
                
                String desc = rs.getString("description");
                desc = (desc == null) ? "" : desc.replace("\n", " ").replace("\"", "\\\""); 
                json.append("\"description\":\"").append(desc).append("\",");
                
                String imgUrl = rs.getString("image_url");
                imgUrl = (imgUrl == null) ? "" : imgUrl.replace("\n", "").replace("\"", "\\\"");
                json.append("\"imageUrl\":\"").append(imgUrl).append("\",");
                
                json.append("\"latitude\":").append(rs.getDouble("latitude")).append(",");
                json.append("\"longitude\":").append(rs.getDouble("longitude"));
                json.append("}");
                first = false;
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
        json.append("]");
        return json.toString();
    }

    private static String extractJsonValue(String json, String key) {
        int startIndex = json.indexOf(key);
        if (startIndex == -1) return "";
        startIndex += key.length();
        int endIndex = json.indexOf("\"", startIndex);
        if (endIndex == -1 || key.contains("lat") || key.contains("lon")) {
            endIndex = json.indexOf(",", startIndex);
            if (endIndex == -1) endIndex = json.indexOf("}", startIndex);
        }
        return json.substring(startIndex, endIndex).trim();
    }
}