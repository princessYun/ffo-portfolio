# FFO · Fit for the Occasion

날짜·상황·분위기·예산에 맞는 코디를 찾고 장롱에 담아 조합해 보는 FFO의 공개 포트폴리오 샘플입니다. 로그인이나 API 키 없이 실행할 수 있습니다.

[포트폴리오 샘플 열기](https://princessyun.github.io/ffo-portfolio/) · [FFO 운영 사이트](https://scene-occasion-style.darkcape5.chatgpt.site/)

## 샘플 체험

1. 외출 조건을 고르고 **코디 추천 보기**를 누릅니다. 추천 카드의 **장롱에 담기**를 누르면 샘플 옷을 바로 고를 수 있습니다.
2. **나의 장롱**에서 상의와 하의를 선택하고 **두 옷 함께 입어보기**를 누릅니다. **가상 착장 미리보기**에서 **샘플 코디 불러오기**를 눌러 바로 시작할 수도 있습니다.
3. 상의·하의 목록의 썸네일을 보고 옷을 바꾼 뒤 **상의·하의 조합 보기**를 누르면 오른쪽에 두 옷이 함께 표시됩니다. **한 벌**로도 볼 수 있습니다.

샘플에는 시연용 의류 일러스트와 예시 가격을 사용합니다. 직접 등록한 옷은 현재 브라우저의 장롱에 보관되며, 샘플 옷과 참고 인물 사진은 새로고침하면 사라집니다. 조합 미리보기는 브라우저에서 옷 사진을 나란히 보여줍니다. 인물 사진에 실제로 옷을 입히려면 운영 사이트의 무료 착장을 이용하세요. [FFO 운영 사이트](https://scene-occasion-style.darkcape5.chatgpt.site/#fitting)

## 로컬 실행

Node.js 22.13 이상이 필요합니다.

```sh
npm ci
npm run dev
```

콘솔에 표시된 주소를 엽니다. YouTube와 쇼핑몰은 직접 검색 링크로 열 수 있습니다.

## 코드 안내

| 코드 | 역할 |
| --- | --- |
| `app/planner.tsx` | 코디 추천, 추천 옷 저장, 장롱 |
| `app/fitting-preview.tsx` | 사진이 있는 옷 선택 목록과 상의·하의 미리보기 |
| `lib/demo-looks.mjs`, `lib/planner.mjs` | 샘플 추천, 계절, 검색과 예산 규칙 |
| `lib/owned-wardrobe.ts` | 직접 등록한 내 옷의 IndexedDB 보관 |
| `lib/stylist-server.mjs`, `tests/` | 운영 연동 예제 및 모의 테스트 |

```sh
npm test
npm run build
```

빌드 결과는 `dist/`에 생성됩니다. `npm run preview`로 결과를 로컬에서 실행할 수 있습니다.
