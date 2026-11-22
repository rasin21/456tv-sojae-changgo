# 456tv 소재창고

캡컷(CapCut) PC 옆에 띄워 두고 쓰는 무료 소재 검색 도구입니다. 스톡 영상·사진·아이콘·효과음을 검색해서 캡컷 타임라인으로 바로 끌어놓습니다.

- 버전: 1.2.0 (Electron, Windows 10/11 64비트)
- 소재 출처: Pexels · Pixabay · Coverr · Openverse · Iconify · Freesound (GIPHY·KLIPY는 안심 모드를 끄면 표시)
- 자세한 사용법: [사용설명서.html](사용설명서.html)

## 설치
[Releases](../../releases)에서 `456tv-sojae-changgo-setup-1.2.0.exe`(456tv 소재창고 설치 파일)를 받아 실행합니다. 코드 서명이 없어 "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누릅니다.

## API 키
Pexels·Pixabay·Freesound·Coverr는 각자 발급받은 무료 키를 앱의 ⚙ 설정에 넣어 씁니다. 키는 그 PC의 `%APPDATA%\456tv\settings.json`에만 저장되고, 이 저장소와 설치 파일에는 들어 있지 않습니다.

## 폴더 구조
- `main.js`: Electron 메인 프로세스 (창, 끌어놓기, 파일 복사, 캡컷 실행)
- `app/`: 화면 코드 (`js/api/`에 사이트별 검색 모듈)
- `build/`: 아이콘
- 이 저장소의 코드는 설치 파일 안 `resources/app.asar`에서 꺼낸 것입니다. 빌드 설정(electron-builder)은 들어 있지 않습니다.

## 점검 메모 (2026-11-22)
- 설치 파일 SHA-256: `2ce01e142c97bf9ab557db3dc73c63a1bcd06c0e6597b3345531d3510c08daa1`
- NSIS 설치 파일, 코드 서명 없음
- 앱 코드에 API 키·개인정보 없음. 외부 통신은 위 소재 사이트 API만 사용합니다.
- 화면 창이 `nodeIntegration: true`, `contextIsolation: false`로 설정돼 있습니다. 앱 안 파일만 불러오므로 지금은 문제가 없습니다. 다만 다음 버전에서는 preload로 바꾸는 것이 안전합니다.
