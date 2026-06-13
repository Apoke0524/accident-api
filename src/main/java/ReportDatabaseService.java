import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;

public class ReportDatabaseService {

    // 1. 你的 Neon 資料庫連線資訊 (建議未來改用環境變數讀取)
    // 注意：我幫你把 URL 裡面的明文密碼拿掉了，因為用 DriverManager 傳遞 user 和 pass 就夠了，這樣比較安全。
    private static final String dbUrl = "jdbc:postgresql://ep-raspy-mouse-aorx8kmf.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channelBinding=require";
    private static final String dbUser = "neondb_owner";
    private static final String dbPass = "npg_l0wOXjkovDe3";

    // 2. 接收前端資料並寫入 Neon 的方法
    public void insertUserReport(String type, String location, String situation, String description, String imageUrl, double lat, double lng) {
        
        // 準備 SQL 插入語法 (使用 ? 防止 SQL Injection 資料隱碼攻擊)
        String sql = "INSERT INTO user_reports (accident_type, location_name, situation, description, image_url, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)";

        // 3. 建立連線並執行寫入
        try (Connection conn = DriverManager.getConnection(dbUrl, dbUser, dbPass);
             PreparedStatement pstmt = conn.prepareStatement(sql)) {

            // 將變數塞入 SQL 語句中
            pstmt.setString(1, type);
            pstmt.setString(2, location);
            pstmt.setString(3, situation);
            pstmt.setString(4, description);
            pstmt.setString(5, imageUrl);
            pstmt.setDouble(6, lat);
            pstmt.setDouble(7, lng);

            // 執行更新
            int rowsAffected = pstmt.executeUpdate();
            
            if (rowsAffected > 0) {
                System.out.println("✅ 成功將通報資料寫入 Neon 資料庫！");
            }

        } catch (SQLException e) {
            System.err.println("❌ 寫入 Neon 資料庫失敗：");
            e.printStackTrace();
        }
    }
}