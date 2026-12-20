# 실시간 통역 (live-interpreter)

갤럭시 홈 화면에 설치해 쓰는 실시간 통역 앱입니다. 구글 `gemini-4-live-translate`를 씁니다.

> 다른 프로젝트(meeting-scribe, Claude의 "통역 노트")와 별개입니다. 저장소도 따로 씁니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `index.html` | 화면 구성 |
| `style.css` | 디자인 |
| `app.js` | 버튼, 자막, 소리, 기록 |
| `gemini.js` | 구글 연결 (모델 이름, 자동 재연결) |
| `mic-worklet.js` | 마이크 소리 변환 |
| `sw.js`, `manifest.webmanifest`, `icons/` | 앱 설치용 |

## 올리기 (GitHub Pages)

1. 이 폴더의 파일을 저장소 `live-interpreter`의 `main` 맨 위에 둡니다.
2. 저장소 Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save
3. 주소: `https://<GitHub 아이디>.github.io/live-interpreter/`

## 폰에 설치 (갤럭시)

1. 크롬으로 위 주소를 엽니다.
2. 메뉴(⋮) → 홈 화면에 추가 → 설치
3. 앱의 설정에 구글 API 키를 붙여넣습니다. 키 발급: https://aistudio.google.com/apikey

## 주의

- **API 키를 코드나 저장소에 넣지 마세요.** 키는 폰 안에만 저장됩니다.
- 무료 등급의 음성과 글은 구글 제품 개선에 쓰일 수 있습니다. 기업 미팅이나 미공개 정보에는 쓰지 않습니다.
- 폰 화면이 켜져 있어야 통역이 이어집니다. 강연 중에는 "화면 어둡게"를 씁니다.
- 원문과 번역의 줄 나눔은 조금 어긋날 수 있습니다.
