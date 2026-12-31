# KM Bridge 펌웨어

ESP32-S3 보드 하나로 블루투스·USB 키보드와 마우스를 PC·폰 여러 대에 연결해 두고, 단축키나 마우스 버튼으로 입력 대상을 바꾸는 "KM Bridge"의 빌드된 펌웨어입니다.

- 대상 보드: **ESP32-S3-DevKitC-1 N16R8** (플래시 16MB), **ESP32-S3-Zero** (플래시 4MB). 보드마다 파일이 다릅니다.
- 최신 파일: **[Releases](https://github.com/JinwooJang/km-bridge-firmware/releases/latest)**

## 파일

| 파일 | 쓰는 곳 |
|---|---|
| `km-bridge-update-x.x.x.bin` | 이미 KM Bridge가 들어 있는 보드를 **폰이나 PC의 설정 화면에서 업데이트**할 때 |
| `km-bridge.bin` | 빈 보드에 **처음 설치**할 때 (PC에서 0x0 위치에 기록) |
| `km-bridge-zero-update-x.x.x.bin`, `km-bridge-zero.bin` | **ESP32-S3-Zero**용 업데이트 파일과 처음 설치 파일 |
| `SHA256SUMS.txt` | 파일이 온전한지 확인용 |

## 인터넷 웹페이지로 쓰기 (1.5.0부터)

갤럭시 폰이나 컴퓨터의 Chrome에서 **[jinwoojang.github.io/km-bridge-firmware](https://jinwoojang.github.io/km-bridge-firmware/)** 를 열면 설정, 업데이트, 재미있는 기능이 다 있습니다. 처음 한 번만 화면의 숫자 네 개를 보드에 연결된 키보드로 치거나 보드의 버튼을 한 번 누릅니다. 보드가 여는 설정 화면(`http://192.168.7.1`)과 재미있는 기능은 인터넷 없이 그대로 됩니다.

기능을 직접 만들어 올리는 방법은 같은 페이지의 [내가 만들어 올리기](https://jinwoojang.github.io/km-bridge-firmware/make/)에 있습니다.

## 업데이트하기

새 버전은 저절로 받습니다. 보드는 Wi-Fi에 접속하지 않고, 인터넷은 PC나 폰의 것을 씁니다. 30초쯤 걸리며 연결해 둔 PC·폰·키보드·마우스와 설정은 그대로 남습니다.

**PC·Mac** (보드에 1.3.22 이상)
1. 보드의 **USB 단자**를 컴퓨터에 연결하고 브라우저에서 `http://192.168.7.1` 을 엽니다.
2. 맨 위에 뜨는 **새 펌웨어가 나왔어요 → 업데이트**를 누릅니다. ⚙ → 펌웨어 업데이트에서도 같습니다.

**갤럭시 폰** (보드에 1.3.22 이상)
1. 보드의 **USB 단자**를 폰에 USB-C 선으로 연결합니다.
2. **Chrome**으로 **[jinwoojang.github.io/km-bridge-firmware](https://jinwoojang.github.io/km-bridge-firmware/)** 를 열고 **업데이트**를 누릅니다.
3. **보드 연결** → 목록에서 **KM Bridge** → **업데이트**. 끝났다고 나올 때까지 선을 뽑지 않습니다.

**파일로 올리기** (인터넷이 없는 곳, 또는 보드가 1.3.19~1.3.21일 때)
1. [Releases](https://github.com/JinwooJang/km-bridge-firmware/releases/latest)에서 `km-bridge-update-x.x.x.bin` 을 받습니다.
2. 컴퓨터에서 `http://192.168.7.1` → ⚙ → **펌웨어 업데이트** → 받아 둔 파일을 고릅니다.

- iPhone·iPad의 브라우저에는 USB로 보내는 기능이 없습니다. 컴퓨터나 갤럭시 폰에서 올리세요.
- KM Bridge 펌웨어가 아닌 파일, 다른 보드용 파일, 잘리거나 깨진 파일은 보드가 받지 않습니다. 1.5.0부터는 서명된 공식 파일만 받습니다.
- 새 버전이 켜지지 않으면 보드가 이전 버전으로 저절로 돌아갑니다.

## 처음 설치하기 (PC, 한 번만)

빈 보드이거나 1.3.18 이하가 들어 있는 보드는 PC에서 한 번 기록해야 합니다.

1. [esptool](https://docs.espressif.com/projects/esptool/)을 설치합니다: `pip install esptool`
2. 보드의 **UART 단자**를 PC에 연결합니다. ESP32-S3-Zero는 **B 버튼을 누른 채** USB 선을 꽂습니다.
3. `km-bridge.bin`(ESP32-S3-Zero는 `km-bridge-zero.bin`) 을 받은 폴더에서 실행합니다.

```
python -m esptool --chip esp32s3 write_flash 0x0 km-bridge.bin
```

`km-bridge.bin` 을 이렇게 기록하면 보드에 저장된 연결 정보와 설정이 지워집니다. 그다음부터는 위의 "업데이트하기"를 쓰면 지워지지 않습니다.

## 오픈소스 고지

이 펌웨어는 다음 오픈소스 소프트웨어를 포함합니다.

- [ESP-IDF](https://github.com/espressif/esp-idf) (Apache License 2.0), Espressif Systems
- [Apache NimBLE](https://github.com/apache/mynewt-nimble) (Apache License 2.0)
- [TinyUSB](https://github.com/hathach/tinyusb) (MIT License)
- [lwIP](https://savannah.nongnu.org/projects/lwip/) (BSD License)
- [FreeRTOS](https://www.freertos.org/) (MIT License)
- [Mbed TLS](https://github.com/Mbed-TLS/mbedtls) (Apache License 2.0)
