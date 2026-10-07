import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

// Local-only browser verification server. No production credentials are used.
public class LocalTestServer {
    public static void main(String[] args) throws Exception {
        Path root = Path.of(args.length > 0 ? args[0] : ".").toAbsolutePath().normalize();
        DatabaseConnectionFactory database = TestDatabase.create();
        AtomicBoolean unavailable = new AtomicBoolean(false);
        DatabaseConnectionFactory connections = () -> {
            if (unavailable.get()) throw new SQLException("Simulated local test outage");
            return database.open();
        };
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 8765), 0);
        server.createContext("/api/accidents", new AccidentService.AccidentHandler(connections));
        server.createContext("/api/reports", new ReportApiServer.ReportHandler(new ReportDatabaseService(connections)));
        server.createContext("/test/database", exchange -> {
            if (exchange.getRequestMethod().equals("POST")) unavailable.set(!unavailable.get());
            ApiResponses.send(exchange, 200, java.util.Map.of("unavailable", unavailable.get()));
            exchange.close();
        });
        server.createContext("/test-support.js", exchange -> {
            byte[] bytes = Files.readAllBytes(root.resolve("tests/browser-fixture.js"));
            exchange.getResponseHeaders().set("Content-Type", "application/javascript; charset=UTF-8");
            exchange.sendResponseHeaders(200, bytes.length);
            try (var output = exchange.getResponseBody()) { output.write(bytes); }
        });
        server.createContext("/", exchange -> {
            String pathname = exchange.getRequestURI().getPath();
            Path file = root.resolve(pathname.equals("/") ? "index.html" : pathname.substring(1)).normalize();
            // Only serve frontend assets; never expose repository/configuration files.
            boolean allowed = pathname.equals("/") || pathname.equals("/index.html") || pathname.equals("/style.css")
                    || pathname.startsWith("/JS/") || pathname.startsWith("/alert/audio/")
                    || (pathname.startsWith("/data/") && pathname.endsWith(".json"))
                    || pathname.equals("/alert.png") || pathname.equals("/my-moto.png");
            if (!allowed || !file.startsWith(root) || !Files.isRegularFile(file)) {
                exchange.sendResponseHeaders(404, -1);
                exchange.close();
                return;
            }
            byte[] bytes = Files.readAllBytes(file);
            String contentType = pathname.endsWith(".js") ? "application/javascript" : pathname.endsWith(".css") ? "text/css"
                    : pathname.endsWith(".json") ? "application/json" : pathname.endsWith(".mp3") ? "audio/mpeg" : pathname.endsWith(".png") ? "image/png" : "text/html";
            if (file.getFileName().toString().equals("index.html")) {
                String html = new String(bytes, StandardCharsets.UTF_8).replace("<head>", "<head><script src=\"/test-support.js\"></script>");
                bytes = html.getBytes(StandardCharsets.UTF_8);
            }
            exchange.getResponseHeaders().set("Content-Type", contentType + (contentType.startsWith("text/") || contentType.contains("javascript") ? "; charset=UTF-8" : ""));
            exchange.sendResponseHeaders(200, bytes.length);
            try (var output = exchange.getResponseBody()) { output.write(bytes); }
        });
        server.setExecutor(Executors.newCachedThreadPool());
        server.start();
        System.out.println("Local test app: http://127.0.0.1:8765 (isolated H2 database, simulated GPS)");
    }
}
