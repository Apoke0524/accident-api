# 第一階段：編譯
FROM maven:3.8.6-eclipse-temurin-17 AS build
WORKDIR /app
COPY . .
RUN mvn clean package -DskipTests

# 第二階段：執行
FROM eclipse-temurin:17-jre
WORKDIR /app
# 從 build 階段複製產出的 JAR
COPY --from=build /app/target/accident-api-1.0-jar-with-dependencies.jar app.jar

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]