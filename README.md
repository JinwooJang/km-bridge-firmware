# KM Bridge 펌웨어

ESP32-S3 보드 하나로 블루투스·USB 키보드와 마우스를 PC·폰 여러 대에 연결해 두고, 단축키나 마우스 버튼으로 입력 대상을 바꾸는 "KM Bridge"의 빌드된 펌웨어입니다.

- 대상 보드: **ESP32-S3-DevKitC-1 N16R8** (플래시 16MB)
- 최신 파일: **[Releases](https://github.com/JinwooJang/km-bridge-firmware/releases/latest)**

## 파일

| 파일 | 쓰는 곳 |
|---|---|
| `km-bridge-update-x.x.x.bin` | 이미 KM Bridge가 들어 있는 보드를 **폰이나 PC의 설정 화면에서 업데이트**할 때 |
| `km-bridge.bin` | 빈 보드에 **처음 설치**할 때 (PC에서 0x0 위치에 기록) |
| `SHA256SUMS.txt` | 파일이 온전한지 확인용 |

## 폰으로 업데이트하기 (1.3.19 이상이 들어 있는 보드)

1. 폰에서 이 페이지의 [Releases](https://github.com/JinwooJang/km-bridge-firmware/releases/latest)에 들어가 `km-bridge-update-x.x.x.bin` 을 받습니다.
2. 보드의 **USB 단자**를 폰에 USB-C 선으로 연결합니다.
3. 알림창의 **"네트워크에 로그인"** 을 눌러 설정 화면을 엽니다.
4. ⚙ → **펌웨어 업데이트** → **받아 둔 파일 고르기** → 받은 파일 선택 → **업데이트**.
5. 30초쯤 뒤 보드가 새 버전으로 다시 켜집니다.

- 연결해 둔 PC·폰·키보드·마우스와 설정은 그대로 남습니다.
- 새 버전이 켜지지 않으면 보드가 이전 버전으로 저절로 돌아갑니다.
- 로그인 창에서 파일 고르기가 열리지 않으면, Wi-Fi와 모바일 데이터를 잠깐 끄고 Chrome에서 `http://192.168.7.1` 을 열어 같은 순서로 진행합니다.
- PC에서는 보드의 USB 단자를 PC에 연결하고 브라우저에서 `http://192.168.7.1` 을 열면 같은 화면이 나옵니다.

## 처음 설치하기 (PC, 한 번만)

빈 보드이거나 1.3.18 이하가 들어 있는 보드는 PC에서 한 번 기록해야 합니다.

1. [esptool](https://docs.espressif.com/projects/esptool/)을 설치합니다: `pip install esptool`
2. 보드의 **UART 단자**를 PC에 연결합니다.
3. `km-bridge.bin` 을 받은 폴더에서 실행합니다.

```
python -m esptool --chip esp32s3 write_flash 0x0 km-bridge.bin
```

`km-bridge.bin` 을 이렇게 기록하면 보드에 저장된 연결 정보와 설정이 지워집니다. 그다음부터는 위의 "폰으로 업데이트하기"를 쓰면 지워지지 않습니다.

## 오픈소스 고지

이 펌웨어는 다음 오픈소스 소프트웨어를 포함합니다.

- [ESP-IDF](https://github.com/espressif/esp-idf) (Apache License 2.0), Espressif Systems
- [Apache NimBLE](https://github.com/apache/mynewt-nimble) (Apache License 2.0)
- [TinyUSB](https://github.com/hathach/tinyusb) (MIT License)
- [lwIP](https://savannah.nongnu.org/projects/lwip/) (BSD License)
- [FreeRTOS](https://www.freertos.org/) (MIT License)
- [Mbed TLS](https://github.com/Mbed-TLS/mbedtls) (Apache License 2.0)
