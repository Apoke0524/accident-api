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
            String method = exchange.getRequestMethod();
            System.out.println("👉 收到 /api/reports 請求！方法: " + method);

            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            try {
                if ("OPTIONS".equals(method)) {
                    exchange.sendResponseHeaders(204, -1);
                } 
                else if ("POST".equals(method)) {
                    System.out.println("📥 處理 POST (新增通報)...");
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
                    exchange.sendResponseHeaders(200, response.getBytes("UTF-8").length);
                    OutputStream os = exchange.getResponseBody();
                    os.write(response.getBytes("UTF-8"));
                    os.close();
                } 
                else if ("DELETE".equals(method)) {
                    System.out.println("🗑️ 處理 DELETE (刪除通報)...");
                    String path = exchange.getRequestURI().getPath();
                    String idStr = path.substring(path.lastIndexOf('/') + 1);
                    int id = Integer.parseInt(idStr);
                    
                    deleteFromNeon(id);

                    String response = "{\"status\": \"deleted\"}";
                    exchange.sendResponseHeaders(200, response.getBytes("UTF-8").length);
                    OutputStream os = exchange.getResponseBody();
                    os.write(response.getBytes("UTF-8"));
                    os.close();
                } 
                else if ("GET".equals(method)) {
                    String query = exchange.getRequestURI().getQuery();
                    
                    if (query != null && query.contains("id=")) {
                        System.out.println("🖼️ 處理 GET (單獨讀取照片)...");
                        int id = Integer.parseInt(query.split("id=")[1].split("&")[0]); 
                        String imageUrl = fetchImageOnlyFromNeon(id);
                        
                        exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
                        
                        // 💡 關鍵修復 1：設定長度為 0，強制啟用「Chunked Transfer Encoding 分塊傳輸」
                        exchange.sendResponseHeaders(200, 0); 
                        
                        // 💡 關鍵修復 2：直接用串流分段寫入，不建立巨大的 byte[]，防止記憶體塞爆
                        OutputStream os = exchange.getResponseBody();
                        os.write("{\"imageUrl\":\"".getBytes("UTF-8"));
                        os.write(imageUrl.getBytes("UTF-8"));
                        os.write("\"}".getBytes("UTF-8"));
                        os.close();
                        
                        System.out.println("✅ 單獨照片回傳成功！Base64 長度：" + imageUrl.length());
                    } 
                    else {
                        System.out.println("🔍 處理 GET (讀取通報 - 輕量版)...");
                        String jsonResponse = fetchAllFromNeon();
                        
                        byte[] responseBytes = jsonResponse.getBytes("UTF-8");
                        exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
                        exchange.sendResponseHeaders(200, responseBytes.length);
                        
                        OutputStream os = exchange.getResponseBody();
                        os.write(responseBytes);
                        os.close();
                        System.out.println("✅ GET 輕量版回傳成功！");
                    }
                } 
                else {
                    System.out.println("⚠️ 收到未知方法：" + method);
                    exchange.sendResponseHeaders(405, -1);
                }
            } catch (Exception e) {
                System.err.println("❌ 處理請求時發生致命錯誤：");
                e.printStackTrace();
                exchange.sendResponseHeaders(500, -1);
            } finally {
                exchange.close();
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

    private static String fetchAllFromNeon() throws Exception {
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
            throw e; 
        }
        json.append("]");
        return json.toString();
    }

    private static String fetchImageOnlyFromNeon(int id) {
        String sql = "SELECT image_url FROM user_reports WHERE id = ?";
        try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
             PreparedStatement pstmt = conn.prepareStatement(sql)) {
            pstmt.setInt(1, id);
            try (ResultSet rs = pstmt.executeQuery()) {
                if (rs.next()) {
                    String imgUrl = rs.getString("image_url");
                    // 💡 關鍵修復 3：強制清除 Base64 內所有隱藏的換行符號 (\r, \n) 與引號，保證 JSON 解析 100% 成功
                    return (imgUrl == null) ? "" : imgUrl.replaceAll("[\\r\\n\\t\"]", "");
                }
            }
        } catch (Exception e) {
            System.err.println("❌ 讀取照片失敗：");
            e.printStackTrace();
        }
        return "";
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
