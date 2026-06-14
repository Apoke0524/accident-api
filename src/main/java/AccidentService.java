import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.sql.*;
import java.util.*;

class Accident {
    String type;
    double lat;
    double lng;
    String site;
    String weather;

    public Accident(String type, double lat, double lng, String site, String weather) {
        this.type = type;
        this.lat = lat;
        this.lng = lng;
        this.site = site;
        this.weather = weather;
    }
}

public class AccidentService {

    private static final String dbUrl = System.getenv("DB_URL");
    private static final String dbUser = System.getenv("DB_USER");
    private static final String dbPass = System.getenv("DB_PASS");

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "10000"));
        
        // 🌟 修正：綁定 0.0.0.0 確保 Render 外部流量進得來
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        
        // 🌟 1. 負責派發政府車禍圖資
        server.createContext("/api/accidents", new AccidentHandler());
        
        // 🌟 2. 負責接收與派發玩家的通報 (直接呼叫另一個檔案的 Handler)
        server.createContext("/api/reports", new ReportApiServer.ReportHandler());
        server.createContext("/api/get-reports", new ReportApiServer.GetReportsHandler());

        server.setExecutor(null); 
        
        System.out.println("========================================");
        System.out.println("🚀 雲端 API 伺服器啟動中...");
        System.out.println("📡 監聽埠號 (Port): " + port);
        System.out.println("========================================");
        server.start();
    }

    static class AccidentHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type");

            if (exchange.getRequestMethod().equalsIgnoreCase("OPTIONS")) {
                exchange.sendResponseHeaders(204, -1);
                return;
            }

            exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");

            List<Accident> list = new ArrayList<>();
            String sql = "SELECT accident_type, latitude, longitude, address, weather FROM accident_data";

            try {
                Class.forName("org.postgresql.Driver");
                
                if (dbUrl == null) {
                    throw new Exception("環境變數 DB_URL 未設定！請在雲端平台設定 Environment Variables。");
                }

                try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
                     PreparedStatement pstmt = conn.prepareStatement(sql);
                     ResultSet rs = pstmt.executeQuery()) {

                    while (rs.next()) {
                        list.add(new Accident(
                            rs.getString("accident_type"),
                            rs.getDouble("latitude"),
                            rs.getDouble("longitude"),
                            rs.getString("address"),
                            rs.getString("weather")
                        ));
                    }
                    System.out.println("✅ 資料庫查詢成功，共回傳 " + list.size() + " 筆。");
                }
            } catch (Exception e) {
                System.err.println("❌ API 處理失敗: " + e.getMessage());
                e.printStackTrace();
            }

            StringBuilder json = new StringBuilder("[");
            for (int i = 0; i < list.size(); i++) {
                Accident a = list.get(i);
                String safeSite = (a.site != null) ? a.site.replace("\"", "\\\"") : "";
                String safeWeather = (a.weather != null) ? a.weather.replace("\"", "\\\"") : "";

                json.append(String.format(Locale.US, 
                    "{\"type\":\"%s\", \"lat\":%f, \"lng\":%f, \"site\":\"%s\", \"weather\":\"%s\"}",
                    a.type, a.lat, a.lng, safeSite, safeWeather));
                
                if (i < list.size() - 1) json.append(",");
            }
            json.append("]");

            byte[] response = json.toString().getBytes("UTF-8");
            exchange.sendResponseHeaders(200, response.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(response);
            }
        }
    }
}