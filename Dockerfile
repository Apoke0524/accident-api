# 第一階段：使用 Maven 進行編譯 (使用 Temurin 鏡像)
FROM maven:3.8.6-eclipse-temurin-17 AS build
COPY . .
RUN mvn clean package -DskipTests

# 第二階段：執行階段 (使用 JRE 輕量版)
FROM eclipse-temurin:17-jre
# 複製剛才編譯好的 JAR 檔 (請確認檔名與 pom.xml 一致)
COPY --from=build /target/accident-api-1.0-jar-with-dependencies.jar app.jar

# 開放 Port 8080
EXPOSE 8080

# 啟動指令
ENTRYPOINT ["java", "-jar", "app.jar"]