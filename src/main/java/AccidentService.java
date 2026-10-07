import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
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


    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "10000"));
        
        // 🌟 修正：綁定 0.0.0.0 確保 Render 外部流量進得來
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        
        // 🌟 1. 負責派發政府車禍圖資
        server.createContext("/api/accidents", new AccidentHandler());
        
        // 🌟 2. 負責接收與派發玩家的通報 (直接呼叫另一個檔案的 Handler)
        server.createContext("/api/reports", new ReportApiServer.ReportHandler());

        server.setExecutor(null); 
        
        System.out.println("========================================");
        System.out.println("🚀 雲端 API 伺服器啟動中...");
        System.out.println("📡 監聽埠號 (Port): " + port);
        System.out.println("========================================");
        server.start();
    }

    static class AccidentHandler implements HttpHandler {
        private final DatabaseConnectionFactory connections;

        AccidentHandler() { this(DatabaseConnectionFactory.fromEnvironment()); }

        AccidentHandler(DatabaseConnectionFactory connections) { this.connections = connections; }
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, OPTIONS");
            exchange.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type");

            if (exchange.getRequestMethod().equalsIgnoreCase("OPTIONS")) {
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
                return;
            }
            if (!exchange.getRequestMethod().equalsIgnoreCase("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET, OPTIONS");
                ApiResponses.error(exchange, 405, "method_not_allowed");
                exchange.close();
                return;
            }

            exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");

            List<Accident> list = new ArrayList<>();
            String sql = "SELECT accident_type, latitude, longitude, address, weather FROM accident_data";

            try {
                try (Connection conn = connections.open();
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
            } catch (SQLException e) {
                System.err.println("❌ API 處理失敗: " + e.getMessage());
                e.printStackTrace();
                ApiResponses.error(exchange, 503, "database_unavailable");
                exchange.close();
                return;
            }
            try {
                ApiResponses.send(exchange, 200, list);
            } finally {
                exchange.close();
            }
        }
    }
}
