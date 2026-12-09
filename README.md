# 좀비세계정복

실제 이베리아반도 지도에서 술사가 서로 다른 묘지의 좀비 세력을 지휘하는 턴제 전략 게임 기획 시안입니다.

[GitHub Pages에서 전선 지도 열기](https://edan2251.github.io/ZombieWorldWar/)

## 시안 보는 방법

첫 화면은 이베리아반도 전선 지도입니다. **합동 진입**에서 아래 **판정 보기**를 누르면 서부 무리가 묘지를 떠나고 두 묘지의 발자국이 중앙에서 이어집니다. **명령 보기**로 처음 배치를 다시 봅니다. 왼쪽 위 **이베리아 전선**에서 네 가지 예시와 **지도 안내**를 열 수 있습니다.

구역을 누르면 점령 세력·주둔·명령이 표시됩니다. 지도를 끌어 이동하고 휠이나 두 손가락으로 확대합니다. 오른쪽 위 나침반에서 확대·축소와 지도 맞춤을 사용할 수 있습니다. 키보드로는 Tab과 Enter로 구역을 선택하고 Esc로 패널을 닫습니다.

| 예시 | 공격과 방어 | 중앙 거점 결과 |
| --- | --- | --- |
| 합동 진입 | 좀비 2 대 인간 1 | 서부 무리가 진입하고 북부 지원 무리는 제자리에 남습니다. |
| 동점 방어 | 좀비 2 대 인간 2 | 인간이 중앙을 지키고 서부 무리는 출발지에 남습니다. |
| 방어 우세 | 좀비 2 대 인간 3 | 방어에 성공한 인간은 중앙을 지킵니다. 좀비의 출발지도 유지됩니다. |
| 인간 탈환 | 인간 3 대 좀비 2 | 인간이 대표 거점을 되찾고 밀려난 좀비는 서부 묘지로 퇴각합니다. |

## 기획과 화풍

- 술사는 미점령지로도 이동하고 공동묘지를 깨웁니다. 도착 턴을 포함한 의식 2턴은 테스트 기준값입니다.
- 좀비는 묘지별로 다른 세력을 이루며, 플레이어가 모두 지휘합니다. 한 지역에는 한 무리가 주둔하고 전력은 진입 또는 방어에 가담한 유효 명령으로 계산합니다.
- 두 묘지의 무리는 서로의 명령을 지원합니다. 자동 확산은 별도 명령이 없는 무리가 빈 미점령 이웃으로 한 칸 전진하는 방식이 첫 테스트 기본값입니다.
- 군대는 이동하고 자경단은 지역을 지킵니다. 술사가 인간과 같은 지역에 남고 보호하는 좀비가 없으면 체포됩니다.
- 국가 점령 기준안은 해당국 군대 해산과 대표 거점 확보입니다. 정복한 나라에도 인간 측이 다시 진입해 대표 거점을 탈환할 수 있습니다.
- 좀비는 허리를 굽히고 한 발을 끄는 형체입니다. 얼굴과 뻗은 손은 창백한 연올리브색, 해진 옷은 탁한 이끼색, 뺨의 그늘은 멍든 자줏빛입니다. 무리가 떠난 자리에는 비석이 남고, 가지와 초승달 표식으로 서부·북부 무리를 구별합니다.
- 미점령지는 마른 흙빛입니다. 좀비가 점령한 구역은 서부의 탁한 올리브색과 북부의 회녹색으로 물들고, 갈라진 흙에 발자국이 이어집니다. 중앙 점령 때 두 묘지의 흔적이 만나면서 마을 창이 어두워집니다. 인간이 탈환하면 중앙의 자국이 끊기고 창이 다시 켜집니다.
- 인간 군대는 창에 불이 켜진 망루, 자경단은 등이 달린 바리케이드입니다. 이동은 실선 화살표, 지원은 점선과 마름모, 퇴각은 일점쇄선입니다. 진입이 막히면 화살표 끝이 가로막대로 바뀝니다.

## 지도와 규칙 자료

실제 해안선과 국경, 두에로·에브로·타호강의 물길은 Natural Earth의 1:50m 자료를 단순화해 표시했습니다. 내부 6개 구역과 묘지·마을·부대 위치는 이 시안을 위한 가상 배치입니다. 이동과 지원은 클래식 Diplomacy의 육상 판정을 참고했습니다.

- [Natural Earth 원본 지리 데이터](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson)
- [Natural Earth 하천 원본](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_rivers_lake_centerlines.geojson)
- [배색과 명도 참고 · Pixel Pow Color Lab](https://pixel-pow.com/)
- [좀비 피부 배색 참고 · Zombicide 공식 도색 가이드 9쪽](https://cdn.svc.asmodee.net/production-zombicide/uploads/dl/Zombicide-Painting-Guide.pdf#page=9)
- [배경 지도 명도·채도 참고 · Ordnance Survey](https://www.ordnancesurvey.co.uk/blog/effective-basemaps)
- [Natural Earth 자료 이용 안내](https://www.naturalearthdata.com/about/terms-of-use/)
- [Diplomacy 공식 빠른 규칙](https://renegadegamestudios.com/content/File%20Storage%20for%20site/Rulebooks/Diplomacy/DiplomacyRGS_QuickStartRules_lo.pdf)

페이지는 빌드 없이 저장소 루트의 `index.html`에서 열립니다.
