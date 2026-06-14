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
        HttpServer server = HttpServer.create(new InetSocketAddress(5051), 0);
        
        // 📥 1. 負責接收前端通報 (POST) 與 刪除通報 (DELETE)
        server.createContext("/api/reports", new ReportHandler());
        
        // 📤 2. 負責派發歷史通報 (GET)
        server.createContext("/api/get-reports", new GetReportsHandler());
        
        server.setExecutor(null);
        server.start();
        
        System.out.println("🚀 Java 後端伺服器已啟動！");
        System.out.println("   - 接收通報 (POST): http://localhost:5051/api/reports");
        System.out.println("   - 刪除通報 (DELETE): http://localhost:5051/api/reports/{id}");
        System.out.println("   - 讀取通報 (GET):  http://localhost:5051/api/get-reports");
    }

    static class ReportHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            // 🌟 修正 CORS 設定：精準允許 Vercel 網域，並允許所有必要的 Header
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "https://accident-api.vercel.app");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "POST, DELETE, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            // 🌟 處理瀏覽器的 OPTIONS 預檢請求
            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }

            if ("POST".equals(exchange.getRequestMethod())) {
                try {
                    InputStream is = exchange.getRequestBody();
                    String body = new String(is.readAllBytes());
                    System.out.println("收到前端通報資料 (包含圖片解析中...)");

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
                    
                    System.out.println("🗑️ 收到刪除請求，準備刪除 ID: " + id);
                    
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
            // 🌟 修正 CORS 設定：精準允許 Vercel 網域
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "https://accident-api.vercel.app");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            // 🌟 致命傷修復：補上 GET 請求的 OPTIONS 預檢處理！
            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }

            if ("GET".equals(exchange.getRequestMethod())) {
                try {
                    System.out.println("🔍 前端正在請求歷史通報資料...");
                    String jsonResponse = fetchAllFromNeon();
                    
                    byte[] responseBytes = jsonResponse.getBytes("UTF-8");
                    exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
                    exchange.sendResponseHeaders(200, responseBytes.length);
                    
                    OutputStream os = exchange.getResponseBody();
                    os.write(responseBytes);
                    os.close();
                    System.out.println("✅ 成功回傳資料給前端！");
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
            int rowsAffected = pstmt.executeUpdate();
            System.out.println("✅ 成功從資料庫刪除 " + rowsAffected + " 筆紀錄。");
            
        } catch (Exception e) {
            System.err.println("❌ 刪除資料庫失敗：");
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
            System.err.println("❌ 撈取資料庫失敗：");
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