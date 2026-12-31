// 인두기 전원 장치. 사이트에서 사용 등록을 하고 버튼을 누르면 릴레이가 켜집니다.
// 보드: ESP32-C3 SuperMini (esp32 보드 패키지 4.0.0 이상)
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <WiFi.h>
#include "secrets.h"

const char* URL = "https://altis-parts.flash7-mission-relay.workers.dev/api/device";

// C3의 2, 8, 9번은 켜질 때 부팅 방식을 정하는 핀이라 릴레이와 버튼에 쓰지 않습니다.
const int RELAY_PIN = 3;    // 릴레이 모듈 S
const int BUTTON_PIN = 10;  // 버튼 한쪽. 다른 쪽은 GND
const int LED_PIN = 8;      // 보드 LED. 깜빡임: 버튼 대기, 켜짐: 전원 켜짐
const int RELAY_ON = HIGH;  // 반대로 움직이는 릴레이면 LOW로 바꿉니다.
const int RELAY_OFF = RELAY_ON == HIGH ? LOW : HIGH;

const unsigned long POLL_MS = 5000;
const unsigned long LOST_MS = 60UL * 1000;                // 이만큼 서버와 말이 안 통하면 끕니다.
const unsigned long MAX_ON_MS = 2UL * 60 * 60 * 1000;     // 서버와 상관없이 이만큼 지나면 끕니다.

// 통신은 다른 작업(task)에서 하고, 릴레이는 loop()에서만 움직입니다. 통신이 멈춰도 끄는 기능은 계속 돕니다.
volatile bool relayOn = false;
volatile uint32_t allowed = 0;        // 서버가 켜도 된다고 한 사용 등록 번호. 0이면 안 됨
volatile uint32_t session = 0;        // 지금 또는 마지막으로 켠 사용 등록 번호
volatile uint32_t pressedOff = 0;     // 버튼으로 끈 사용 등록 번호. 서버에 알리면 0으로 돌아감
volatile unsigned long heardAt = 0;   // 서버에서 마지막으로 답을 들은 시각
unsigned long onAt = 0;
TaskHandle_t netTask;

void setRelay(bool on) {
  digitalWrite(RELAY_PIN, on ? RELAY_ON : RELAY_OFF);
  relayOn = on;
  if (on) onAt = millis();
  xTaskNotifyGive(netTask);  // 바뀐 상태를 바로 서버에 알립니다.
}

void poll(NetworkClientSecure& client) {
  const uint32_t off = pressedOff;
  HTTPClient http;
  http.setConnectTimeout(8000);
  http.setTimeout(8000);
  if (!http.begin(client, URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", "Bearer " IRON_KEY);
  char body[80];
  snprintf(body, sizeof body, "{\"on\":%s,\"session\":%lu,\"off\":%s}", relayOn ? "true" : "false",
           (unsigned long)(off ? off : session), off ? "true" : "false");
  const int status = http.POST(body);
  if (status == 200) {
    const String answer = http.getString();
    unsigned long id = 0;
    if (sscanf(answer.c_str(), "{\"session\":%lu}", &id) == 1) {
      if (off && pressedOff == off) pressedOff = 0;
      allowed = id;
      heardAt = millis();
    }
  } else {
    Serial.printf("서버 응답 %d\n", status);
    if (status == 401) allowed = 0;
  }
  http.end();
}

void network(void*) {
  NetworkClientSecure client;
  client.useBuiltinCACertBundle();
  for (;;) {
    if (WiFi.status() == WL_CONNECTED) poll(client);
    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(POLL_MS));
  }
}

void setup() {
  digitalWrite(RELAY_PIN, RELAY_OFF);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_OFF);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  xTaskCreatePinnedToCore(network, "network", 12288, nullptr, 1, &netTask, 0);
}

// 50ms 동안 눌려 있으면 한 번 눌린 것으로 봅니다. 켤 때부터 눌려 있던 버튼은 무시합니다.
bool buttonPressed() {
  static bool stable = LOW, last = LOW;
  static unsigned long changedAt = 0;
  const bool now = digitalRead(BUTTON_PIN);
  if (now != last) { last = now; changedAt = millis(); }
  if (now == stable || millis() - changedAt < 50) return false;
  stable = now;
  return stable == LOW;
}

void loop() {
  const unsigned long heard = heardAt;  // 다른 작업이 바꾸므로 millis()보다 먼저 읽어야 합니다.
  const unsigned long now = millis();
  const bool fresh = heard != 0 && now - heard < LOST_MS;

  if (relayOn) {
    if (buttonPressed()) {
      pressedOff = session;
      setRelay(false);
    } else if (!fresh || allowed != session || now - onAt > MAX_ON_MS) {
      setRelay(false);
    }
  } else if (buttonPressed() && fresh && allowed != 0 && allowed != pressedOff) {
    session = allowed;
    setRelay(true);
  }

  const bool ready = fresh && allowed != 0 && allowed != pressedOff;
  digitalWrite(LED_PIN, relayOn || (ready && now / 250 % 2) ? LOW : HIGH);  // SuperMini의 LED는 LOW일 때 켜집니다.
  delay(5);
}
