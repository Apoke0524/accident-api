import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

@FunctionalInterface
interface DatabaseConnectionFactory {
    Connection open() throws SQLException;

    static DatabaseConnectionFactory fromEnvironment() {
        return () -> {
            String url = System.getenv("DB_URL");
            if (url == null || url.isBlank()) throw new SQLException("DB_URL is not configured");
            return DriverManager.getConnection(url, System.getenv("DB_USER"), System.getenv("DB_PASS"));
        };
    }
}
