# TRACEFIELD OSINT Console

기본 화면은 공개 OSINT 조회입니다. 사이트에서 입력한 공개 도메인 또는 IP를 서버의 고정 정보 제공자에게 조회합니다.

- 도메인: Cloudflare DNS over HTTPS의 A, AAAA, MX, NS, TXT, CNAME 응답.
- IPv4·IPv6: RIPEstat의 network-info와 prefix-overview에 공개된 BGP 프리픽스, ASN, 네트워크 운영자 표기.
- 내 아카이브: 브라우저로 가져온 JSON·JSONL·CSV와 명시된 가상 샘플 검색.
- 조사 보드: 저장한 기록의 공통 값·의미 있는 태그를 연결. 같은 소유자나 동일인이라는 추론은 하지 않습니다.

조회 결과에는 실제 제공자, 조회 시각, 원본 조회 링크를 표시합니다. 출처별 응답 실패·결과 없음은 따로 표시합니다. 서버는 대상 사이트에 직접 접속하거나 스캔하지 않습니다.

## API

`POST /api/lookup`에 같은 출처의 `Origin`과 `Content-Type: application/json`, 본문 `{"q":"cloudflare.com"}`을 보냅니다. `q`에는 도메인, 공개 IP 또는 HTTP(S) URL을 넣을 수 있습니다. URL은 호스트 이름만 조회합니다.

응답은 `items`, `sources`, `query`, `fetchedAt`, `tookMs`, `mode: "public"`을 포함합니다. 각 소스는 `ok`, `empty`, `error` 중 하나의 상태를 갖습니다. 제공자 장애 시 성공한 소스의 결과는 유지됩니다. 결과 필터·페이지 이동은 같은 조회의 결과를 사용하고, 새로고침 버튼은 제공자를 다시 조회합니다.

제공자 요청은 서버에서 고정된 HTTPS 호스트로만 보내며, 자동 리다이렉트를 허용하지 않습니다. 각 요청은 6초, 응답은 256KiB로 제한합니다. 입력 본문은 2KiB, 조회어는 256자로 제한합니다. 비공개·예약 IP, 로컬 도메인, 이메일 주소, 인증정보가 포함된 URL은 받지 않습니다. OpenSearch 모드의 기존 세션 인증도 조회 API에 적용됩니다.

## 저장과 운영 범위

저장한 기록·조사 보드·검색 이력·가져온 파일은 현재 브라우저의 IndexedDB에 보관합니다. 별도 서버 데이터베이스를 만들거나 다른 사용자에게 공유하지 않습니다. 저장 시점의 사본을 상세 화면에서 확인할 수 있습니다.

유출 자료, 개인 계정 조회 또는 유료 OSINT 서비스의 데이터베이스는 연결하지 않았습니다. OpenSearch는 별도의 사용 권한이 있는 자료를 검색하는 선택 기능입니다. 공개 제공자의 데이터 범위·가용성·이용 조건에 따라 조회 결과가 달라질 수 있습니다.

현재 분산 요청 제한과 서버 결과 캐시는 없습니다. 대규모 공개 운영 전에는 트래픽에 맞게 요청 제한과 비용 관리를 추가해야 합니다. Vercel 및 제공자의 로그 정책이 적용되므로 무기록 서비스라고 보장하지 않습니다.

## 제공자 문서

- [Cloudflare DNS JSON API](https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/)
- [RIPEstat Network Info](https://stat.ripe.net/docs/data-api/api-endpoints/network-info.html)
- [RIPEstat Prefix Overview](https://stat.ripe.net/docs/data-api/api-endpoints/prefix-overview.html)
