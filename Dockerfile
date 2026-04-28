# 第一階段：使用 Maven 進行編譯 (Build Stage)
FROM maven:3.8-openjdk-17-slim AS build
COPY . .
RUN mvn clean package -DskipTests

# 第二階段：執行階段 (Run Stage)
FROM openjdk:17-jdk-slim
# 複製剛才編譯好的 JAR 檔 (請確認檔名與 pom.xml 一致)
COPY --from=build /target/accident-api-1.0-jar-with-dependencies.jar app.jar

# 開放 Port 8080 (Render 會自動對應)
EXPOSE 8080

# 啟動指令
ENTRYPOINT ["java", "-jar", "app.jar"]