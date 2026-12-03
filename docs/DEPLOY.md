# Vercel 배포 안내

## 1. 준비

- Node.js 24 LTS 권장. 로컬 코드는 22 이상에서 실행할 수 있습니다.
- Vercel 계정과 CLI 사용을 위한 인터넷 연결.
- 압축을 푼 프로젝트 폴더.

프로젝트 폴더에는 `package.json`, `vercel.json`, `public/`, `api/`, `server/`가 함께 있어야 합니다. `dist/`만 올리면 서버 로그인과 원격 검색 기능은 배포되지 않습니다.

## 2. Windows에서 배포

프로젝트 폴더의 `deploy.cmd`를 실행합니다. 명령 프롬프트에서 직접 실행하려면 프로젝트 폴더로 이동한 뒤 다음 명령을 사용합니다.

```sh
npx vercel --prod
```

Vercel CLI가 아직 없으면 `npx`가 설치 동의를 요청할 수 있습니다. 최초 실행에서는 브라우저 로그인과 다음 항목을 선택합니다.

1. 배포할 Vercel 계정 또는 팀.
2. 기존 프로젝트 연결 여부. 새 사이트라면 새 프로젝트를 만듭니다.
3. 프로젝트 이름.
4. 현재 폴더가 프로젝트 루트인지 확인.

프로젝트 설정은 `vercel.json`을 따릅니다. 프레임워크를 묻는 경우 `Other`를 선택하고, 빌드 명령과 출력 폴더는 다음과 같습니다.

| 설정 | 값 |
| --- | --- |
| Framework Preset | Other |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js | `24.x`, 프로젝트에서 지정한 버전 사용 |

빌드가 끝나면 CLI가 배포 주소를 출력합니다. 이후 같은 폴더에서 다시 실행하면 연결된 프로젝트로 재배포합니다. `.vercel/`에는 이 프로젝트 연결 정보가 만들어집니다.

**한 번 실행하는 배포 도우미여도 최초 계정 인증과 프로젝트 선택은 사용자가 해야 합니다.** 배포 완료 여부는 CLI의 성공 상태와 실제 사이트 응답으로 확인하세요.

## 3. macOS·Linux

압축을 푼 프로젝트 폴더에서 실행합니다.

```sh
npx vercel --prod
```

Windows와 같은 로그인·프로젝트 선택 절차가 적용됩니다.

## 4. GitHub 연결 방식

1. 이 프로젝트의 소스 파일을 본인의 GitHub 저장소에 올립니다.
2. Vercel의 새 프로젝트 화면에서 해당 저장소를 가져옵니다.
3. `package.json`과 `vercel.json`이 있는 폴더를 Root Directory로 선택합니다.
4. 설정을 확인하고 배포합니다.

`.env`, `.env.local`, 개인 API 키, 실제 비밀 데이터는 커밋하지 마세요. 샘플 모드는 환경변수를 추가하지 않아도 실행됩니다.

## 5. 배포 후 확인

다음 동작을 직접 확인합니다.

- 첫 화면과 샘플 데이터가 나타나는지.
- 검색과 필터를 바꿨을 때 결과가 달라지는지.
- 결과 상세 보기와 저장 기능이 작동하는지.
- JSON·CSV 내보내기가 내려받아지는지.
- 작은 테스트 파일을 가져온 뒤 새로고침해도 해당 브라우저에 남는지.
- 원격 모드에서는 로그아웃 상태에서 보호된 검색이 차단되는지.

이 배포는 사이트 UI와 API 함수를 올립니다. 외부 OpenSearch 클러스터나 실제 데이터는 생성하지 않습니다.

## 6. OpenSearch 모드 활성화

Vercel의 프로젝트 환경변수 화면에서 아래 값을 등록합니다. Preview와 Production 중 필요한 환경을 정확히 선택하고, 변경 후 새 배포를 실행합니다.

```dotenv
SEARCH_MODE=opensearch
OPENSEARCH_URL=https://search.your-domain.example
OPENSEARCH_INDEX=tracefield
OPENSEARCH_USERNAME=read_only_user
OPENSEARCH_PASSWORD=YOUR_PRIVATE_PASSWORD
APP_PASSWORD=YOUR_LONG_WORKSPACE_PASSWORD
SESSION_SECRET=YOUR_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
```

API 키 방식을 사용하는 서버라면 `OPENSEARCH_USERNAME`·`OPENSEARCH_PASSWORD` 대신 `OPENSEARCH_API_KEY`를 설정합니다. 예시 문자열을 실제 값으로 사용하지 마세요. 무작위 서명키는 로컬에서 생성할 수 있습니다.

```sh
node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('base64url'))"
```

앱은 고정된 서버 환경변수의 검색 서버와 인덱스만 조회합니다. 브라우저 입력으로 접속 대상을 바꿀 수 없습니다. 서버 인증 정보는 브라우저로 전달하지 않습니다.

검색 서버 인증 계정에는 최소한의 인덱스 읽기 권한을 부여하세요. 인덱스 생성·적재 권한은 운영자 도구를 실행할 때만 별도 계정으로 사용하면 됩니다. API 키를 사용하는 경우 서버에서 지원하는 키 인증 방식도 확인하세요.

`APP_ORIGIN`을 지정하면 해당 출처를 기준으로 앱 요청을 검증합니다. 예: `https://your-project.vercel.app`. 경로나 끝의 `/` 없이 등록하세요. 고정 도메인을 설정했다면 그 주소를 사용합니다. 서로 다른 Preview 주소를 사용할 때는 해당 환경의 설정도 맞춰야 합니다.

원격 모드에서 인증 또는 서버 설정이 빠지면 앱은 샘플을 실제 결과처럼 표시하지 않고 설정 오류를 반환합니다.

## 7. 로컬 환경변수

프로젝트 루트에 `.env.local`을 만들면 개발 서버와 운영자 적재 도구가 읽습니다. 이미 프로세스에 등록된 환경변수가 우선합니다. `.env.local` 다음에 `.env`를 확인합니다.

실제 비밀값이 든 파일은 ZIP을 공유하거나 저장소에 올리기 전에 제외해야 합니다. 제공된 `.env.example`에는 형식만 유지하세요.

## 8. 자주 생기는 문제

| 증상 | 확인할 사항 |
| --- | --- |
| `node` 또는 `npx`를 찾을 수 없음 | Node.js 설치 후 터미널을 다시 열기 |
| Vercel에서 프로젝트 파일을 찾지 못함 | `package.json`이 있는 폴더에서 배포했는지 확인 |
| 정적 화면은 보이지만 `/api/`가 404 | `api/`를 포함한 전체 소스를 배포했는지 확인 |
| 원격 검색 설정 오류 | 필수 환경변수, 앱 암호 길이, 서명키 길이, HTTPS 주소 확인 |
| 로그인 후에도 인증 실패 | 올바른 배포 도메인인지, `APP_ORIGIN`이 현재 주소와 일치하는지 확인 |
| 원격 검색 실패 | 인덱스 존재, 검색용 인증 권한, 인덱스 매핑, 서버 네트워크 접근 확인 |
| 가져온 파일이 다른 컴퓨터에서 안 보임 | 파일 가져오기는 해당 브라우저의 로컬 저장 기능임 |
| 배포 주소가 바뀌자 저장 기록이 안 보임 | 브라우저 저장소는 사이트 출처별로 분리됨 |

## 참고 문서

- [Vercel CLI에서 배포](https://vercel.com/docs/deployments)
- [vercel deploy](https://vercel.com/docs/cli/deploy)
- [Vercel 프로젝트 설정](https://vercel.com/docs/project-configuration/vercel-json)
- [Vercel 빌드 구성](https://vercel.com/docs/builds/configure-a-build)

플랫폼의 UI와 제한은 변경될 수 있습니다. 실제 계정의 안내와 최신 공식 문서를 함께 확인하세요.
