import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class TdxService {

    private final String clientId = System.getenv("TDX_CLIENT_ID");
    private final String clientSecret = System.getenv("TDX_CLIENT_SECRET");
    private static final String dbUrl = System.getenv("DB_URL");
    private static final String dbUser = System.getenv("DB_USER");
    private static final String dbPass = System.getenv("DB_PASS");

    private String accessToken = "";

    // 2. 刷新 Token
    public void refreshAccessToken() throws Exception {
        if (clientId == null || clientId.isBlank() || clientSecret == null || clientSecret.isBlank()) {
            throw new IllegalStateException("請設定 TDX_CLIENT_ID 與 TDX_CLIENT_SECRET 環境變數後再匯入資料。");
        }
        HttpClient client = HttpClient.newHttpClient();
        String body = "grant_type=client_credentials&client_id=" + URLEncoder.encode(clientId, StandardCharsets.UTF_8)
                + "&client_secret=" + URLEncoder.encode(clientSecret, StandardCharsets.UTF_8);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token"))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 200) {
            String resp = response.body();
            this.accessToken = resp.split("\"access_token\":\"")[1].split("\"")[0];
            System.out.println("✅ TDX Token 刷新成功");
        } else {
            throw new Exception("❌ Token 取得失敗: " + response.body());
        }
    }

    // 3. 核心功能：爬取並寫入雲端
    public void crawlAndStore() throws Exception {
        if (this.accessToken.isEmpty()) refreshAccessToken();

        // --- 分類設定區 ---
        String targetType = "A2"; // <--- 要抓 A1 就改 A1，要抓 A2 就改 A2
        String tdxTypeCode = "A2T1"; // A1 是 A1T1, A2 是 A2T1
        // ----------------

        System.out.println("📡 正在從 TDX 抓取高雄 KHH " + targetType + " 事故歷史資料...");
        
        HttpClient client = HttpClient.newHttpClient();
        // 這裡的 URL 已經動態化了
        String url = "https://tdx.transportdata.tw/api/historical/v1/TrafficAccident/" + tdxTypeCode + "/KHH/DateFilter/2020?$format=json&$top=1000";

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Authorization", "Bearer " + this.accessToken)
                .GET()
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        String jsonResult = response.body();

        System.out.println("📦 收到資料，長度約：" + jsonResult.length() + " 字元");

        Pattern pattern = Pattern.compile("\\{[^\\}]+\\}"); 
        Matcher matcher = pattern.matcher(jsonResult);

        // SQL 語句更新：增加了 accident_type 欄位
        String sql = "INSERT INTO accident_data (accident_type, latitude, longitude, address, weather, data_source) VALUES (?, ?, ?, ?, ?, 'TDX')";

        Class.forName("org.postgresql.Driver");

        try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
             PreparedStatement pstmt = conn.prepareStatement(sql)) {
            
            int count = 0;
            int totalFound = 0;

            while (matcher.find()) {
                totalFound++;
                String item = matcher.group(); 
                
                try {
                    String latStr = extractValue(item, "Lat");
                    String lonStr = extractValue(item, "Lon");
                    String site = extractValue(item, "CaseSite");
                    String weatherCode = extractValue(item, "WeatherCode");

                    if (latStr.equals("0") || lonStr.equals("0") || latStr.isEmpty()) continue;

                    // --- 填入 SQL 參數 (注意順序變了) ---
                    pstmt.setString(1, targetType);          // 類別 (A1 或 A2)
                    pstmt.setDouble(2, Double.parseDouble(latStr));
                    pstmt.setDouble(3, Double.parseDouble(lonStr));
                    pstmt.setString(4, site);
                    
                    String weatherText = "其他";
                    if (weatherCode.equals("1")) weatherText = "晴";
                    else if (weatherCode.equals("2")) weatherText = "雨";
                    else if (weatherCode.equals("3")) weatherText = "陰";
                    pstmt.setString(5, weatherText); 

                    pstmt.executeUpdate();
                    count++;

                    if (count % 100 == 0) System.out.println("...已寫入 " + count + " 筆 " + targetType);

                } catch (Exception e) {
                    continue; 
                }
            }
            System.out.println("🎊 任務完成！");
            System.out.println("👉 類別：" + targetType + " | 原始物件：" + totalFound + " | 成功寫入：" + count);
            
        } catch (Exception e) {
            System.err.println("❌ 資料庫執行錯誤：" + e.getMessage());
        }
    }

    private String extractValue(String json, String key) {
        Pattern p = Pattern.compile("\"" + key + "\":\"?(.*?)\"?[,}]");
        Matcher m = p.matcher(json);
        return m.find() ? m.group(1).trim() : "0";
    }

    public static void main(String[] args) {
        try {
            TdxService service = new TdxService();
            service.crawlAndStore();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
