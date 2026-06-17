import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.io.OutputStream;
import java.io.InputStream;
import java.sql.ResultSet;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;

public class ReportApiServer {


    private static final String dbUrl = System.getenv("DB_URL");
    private static final String dbUser = System.getenv("DB_USER");
    private static final String dbPass = System.getenv("DB_PASS");

    public static class ReportHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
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

   public static class GetReportsHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            // 💡 探測器 1：只要瀏覽器一敲門，馬上印出來！
            System.out.println("👉 收到 /api/reports (民眾通報) 請求！方法: " + exchange.getRequestMethod());
            
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }

            if ("GET".equals(exchange.getRequestMethod())) {
                try {
                    System.out.println("🔍 開始向資料庫查詢民眾通報...");
                    String jsonResponse = fetchAllFromNeon();
                    
                    byte[] responseBytes = jsonResponse.getBytes("UTF-8");
                    exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
                    exchange.sendResponseHeaders(200, responseBytes.length);
                    
                    OutputStream os = exchange.getResponseBody();
                    os.write(responseBytes);
                    os.close();
                    System.out.println("✅ 成功回傳民眾通報資料！");
                    
                } catch (Exception e) {
                    // 💡 探測器 2：如果有錯，立刻大聲呼救並印出錯誤原因！
                    System.err.println("❌ 查詢民眾通報發生致命錯誤：");
                    e.printStackTrace(); 
                    exchange.sendResponseHeaders(500, -1);
                } finally {
                    // 💡 終極防護：不管成功還是失敗，強制掛斷電話！網頁絕對不會再無限轉圈！
                    exchange.close(); 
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

    private static String fetchAllFromNeon() throws Exception { // 讓錯誤往上拋給探測器抓
        StringBuilder json = new StringBuilder("[");
        String sql = "SELECT id, accident_type, description, latitude, longitude FROM user_reports"; 
        
        System.out.println("⚙️ 執行 SQL: " + sql);
        
        try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
             PreparedStatement pstmt = conn.prepareStatement(sql);
             ResultSet rs = pstmt.executeQuery()) {
            
            boolean first = true;
            int count = 0;
            while (rs.next()) {
                if (!first) json.append(",");
                
                json.append("{");
                json.append("\"id\":").append(rs.getInt("id")).append(","); 
                json.append("\"type\":\"").append(rs.getString("accident_type")).append("\",");
                
                String desc = rs.getString("description");
                desc = (desc == null) ? "" : desc.replace("\n", " ").replace("\"", "\\\""); 
                json.append("\"description\":\"").append(desc).append("\",");
                
                json.append("\"latitude\":").append(rs.getDouble("latitude")).append(",");
                json.append("\"longitude\":").append(rs.getDouble("longitude"));
                json.append("}");
                first = false;
                count++;
            }
            System.out.println("📦 從資料庫成功抓出 " + count + " 筆通報資料 (輕量無照片版)");
        } catch (Exception e) {
            System.err.println("❌ 資料庫 SQL 執行失敗！可能是欄位名稱打錯？");
            throw e; // 拋出去讓 Handler 印出紅字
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