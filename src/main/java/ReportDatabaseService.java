import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.sql.SQLException;

public class ReportDatabaseService {
    private final DatabaseConnectionFactory connections;

    public ReportDatabaseService() { this(DatabaseConnectionFactory.fromEnvironment()); }

    ReportDatabaseService(DatabaseConnectionFactory connections) { this.connections = connections; }

    public int insertUserReport(String type, String location, String situation, String description,
                                String imageUrl, double lat, double lng) throws SQLException {
        String sql = "INSERT INTO user_reports (accident_type, location_name, situation, description, image_url, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)";
        try (var conn = connections.open();
             var statement = conn.prepareStatement(sql, new String[] { "id" })) {
            conn.setAutoCommit(false);
            statement.setString(1, type);
            statement.setString(2, location);
            statement.setString(3, situation);
            statement.setString(4, description);
            statement.setString(5, imageUrl);
            statement.setDouble(6, lat);
            statement.setDouble(7, lng);
            if (statement.executeUpdate() != 1) throw new SQLException("Report was not inserted");
            try (var keys = statement.getGeneratedKeys()) {
                if (!keys.next()) throw new SQLException("Report ID was not returned");
                int id = keys.getInt(1);
                if (id <= 0) throw new SQLException("Invalid generated report ID");
                conn.commit();
                return id;
            }
        }
    }

    boolean delete(int id) throws SQLException {
        try (var conn = connections.open();
             var statement = conn.prepareStatement("DELETE FROM user_reports WHERE id = ?")) {
            statement.setInt(1, id);
            return statement.executeUpdate() == 1;
        }
    }

    JsonArray findAll() throws SQLException {
        JsonArray reports = new JsonArray();
        String sql = "SELECT id, accident_type, description, latitude, longitude FROM user_reports";
        try (var conn = connections.open(); var statement = conn.prepareStatement(sql); var rows = statement.executeQuery()) {
            while (rows.next()) {
                JsonObject report = new JsonObject();
                report.addProperty("id", rows.getInt("id"));
                report.addProperty("type", rows.getString("accident_type"));
                report.addProperty("description", rows.getString("description"));
                report.addProperty("latitude", rows.getDouble("latitude"));
                report.addProperty("longitude", rows.getDouble("longitude"));
                reports.add(report);
            }
        }
        return reports;
    }

    // null means the report does not exist; empty means it has no photo.
    String findImage(int id) throws SQLException {
        try (var conn = connections.open();
             var statement = conn.prepareStatement("SELECT image_url FROM user_reports WHERE id = ?")) {
            statement.setInt(1, id);
            try (var rows = statement.executeQuery()) {
                if (!rows.next()) return null;
                String image = rows.getString("image_url");
                return image == null ? "" : image;
            }
        }
    }
}
