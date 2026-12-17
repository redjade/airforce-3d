# 오픈소스 3D 항공기 모델 출처 및 대안 조사 (3D Model Sources)

본 문서는 `airforce-3d` 시뮬레이터에 적용한 고-디테일 `.glb` 항공기 **총 28종(아군 조종 가능 14종 + 적군 AI 14종)**의 원본 출처와, 이중 라이선스 정책(방식 A), 추후 기종 확장·대체를 위한 오픈 라이선스 3D 모델 소스를 정리한 기록입니다.

---

## 1. FlightGear 전체 기체 목록 및 행거 URL (GPL-2.0)

FlightGear 기반 모델은 처음부터 **실물 1:1 미터 치수**, **웹(Three.js)에 적합한 6천~4만 삼각형 규모**, **조종면·랜딩기어·프로펠러·캐노피/램프 파츠 분리 및 XML 힌지 좌표**를 갖추고 있어 브라우저 시뮬레이터용 `.glb` 변환에 가장 적합합니다.

- **FGMEMBERS GitHub 전체 목록 (공개 리포지토리 886개, GPL-2.0)**  
  https://github.com/FGMEMBERS
- **FlightGear 공식 기체 저장소 (FGAddon, SourceForge SVN)**  
  https://sourceforge.net/p/flightgear/fgaddon/
- **FlightGear 공식 기체 위키 카탈로그**  
  https://wiki.flightgear.org/Aircraft
- **FlightGear 공식 기체 ZIP 미러 디렉토리**  
  https://mirrors.ibiblio.org/flightgear/ftp/Aircraft/  
  *(전체 미러 목록: https://www.flightgear.org/download/mirrors/)*
- **Helijah (Emmanuel Baranger) 개인 행거** *(텍스처 1장 기반 경량 GPL 기체 다수)*  
  http://helijah.free.fr/flightgear/hangaren.htm

---

## 2. 이 프로젝트에서 실제 사용한 고-디테일 원본 28종 (아군 14종 + 적군 14종)

변환 파이프라인은 [`scripts/build_b52_glb.py`](../scripts/build_b52_glb.py), [`scripts/build_aircraft_glbs.py`](../scripts/build_aircraft_glbs.py), [`scripts/build_combat_glbs.py`](../scripts/build_combat_glbs.py)에 구현되어 있으며, 상세 저작자·라이선스 내역은 [`public/models/CREDITS.md`](../public/models/CREDITS.md)에 기재되어 있습니다.

### A. 아군 조종 가능 기체 14종 (`public/models/`)

| 기체 | 사용한 원본 저장소 | 라이선스 | 변환 후 GLB 사양 (`public/models/`) |
|---|---|---|---|
| **Boeing B-52H** | https://github.com/FGMEMBERS/B-52F | GPL-2.0 | `b52.glb` — **586.5 KB**, 12,210 tris, 99 prims, 텍스처 1장(1024²) |
| **Lockheed C-130H** | https://github.com/FGMEMBERS/C130 | GPL-2.0 | `c130.glb` — **1,408.6 KB**, 56,231 scene tris(프로펠러 4개 인스턴싱), 16 prims, 텍스처 3장 |
| **Lockheed SR-71A** | https://github.com/FGMEMBERS/Lockheed-SR71 | GPL-2.0 | `sr71.glb` — **982.5 KB**, 27,624 tris, 18 prims, 텍스처 2장 |
| **Junkers Ju 88A-4** | https://github.com/FGMEMBERS/Ju-88 | GPL-2.0 | `ju88.glb` — **570.9 KB**, 8,123 tris, 19 prims, 텍스처 1장(1024²) |
| **Lockheed F-80C** | https://github.com/FGMEMBERS/F80C | GPL-2.0 | `f80.glb` — **570.9 KB**, 6,649 tris, 33 prims, 텍스처 4장 |
| **North American B-25J** | https://github.com/FGMEMBERS/B-25 | GPL-2.0 | `b25.glb` — **1,800.6 KB**, 52,141 tris, 14 prims, 텍스처 2장 |
| **Boeing B-17G** | https://github.com/FGMEMBERS/B-17 | GPL-2.0 | `b17.glb` — **1,220.4 KB**, 34,967 tris, 12 prims, 텍스처 2장 |
| **North American P-51D** *(호위전투기)* | https://github.com/FGMEMBERS/p51d | GPL-2.0 | `p51d.glb` — **2,404.4 KB**, 66,100 tris |
| **North American F-86F** *(호위전투기)* | https://github.com/FGMEMBERS/F-86 | GPL-2.0 | `f86.glb` — **598.4 KB**, 8,521 tris |
| **KF-16 / F-16C** *(호위전투기)* | https://github.com/FGMEMBERS/f16 | GPL-2.0 | `f16.glb` — **373.5 KB**, 4,817 tris |
| **F-15K / F-15** *(호위전투기)* | https://github.com/FGMEMBERS/F-15 | GPL-2.0 | `f15.glb` — **1,673.4 KB**, 33,517 tris |
| **Lockheed Martin F-22A** *(스텔스 전투기)* | https://github.com/FGMEMBERS/Lockheed-Martin-FA-22A-Raptor | GPL-2.0 | `f22.glb` — **677.0 KB**, 16,379 tris |
| **Fairchild Republic A-10** *(공격기)* | https://github.com/FGMEMBERS/A-10 | GPL-2.0 | `a10.glb` — **1,902.8 KB**, 40,703 tris |
| **Northrop Grumman B-2** *(스텔스 전익폭격기)* | https://github.com/FGMEMBERS/B-2 | GPL-2.0 | `b2.glb` — **421.9 KB**, 5,036 tris |

### B. 적군 AI 편대 기체 14종 (`public/models/`)

| 기체 | 사용한 원본 저장소 | 라이선스 | 변환 후 GLB (`public/models/`) |
|---|---|---|---|
| **Messerschmitt Bf 109G-14** | https://github.com/FGMEMBERS/bf109 | GPL-2.0 | `bf109.glb` (**330.7 KB**) |
| **Focke-Wulf Fw 190A-8** | https://github.com/FGMEMBERS/fw190 | GPL-2.0 | `fw190.glb` (**346.4 KB**) |
| **Mitsubishi A6M2 Zero** | https://github.com/FGMEMBERS/A6M2 | GPL-2.0 | `a6m2.glb` (**598.0 KB**) |
| **Heinkel He 111** *(폭격기)* | https://github.com/FGMEMBERS/Heinkel-He-111 | GPL-2.0 | `he111.glb` (**651.2 KB**) |
| **Messerschmitt Me 262** | https://github.com/FGMEMBERS/ME-262 | GPL-2.0 | `me262.glb` (**515.8 KB**) |
| **Mikoyan-Gurevich MiG-15bis** | https://github.com/FGMEMBERS/MiG-15 | GPL-2.0 | `mig15.glb` (**953.6 KB**) |
| **Mikoyan-Gurevich MiG-21bis** | https://github.com/FGMEMBERS/MiG-21bis | **GPL-3.0** | `mig21.glb` (**511.1 KB**) |
| **Mikoyan MiG-31 Foxhound** | https://github.com/FGMEMBERS/mig31-foxhound | GPL-2.0 | `mig31.glb` (**908.3 KB**) |
| **Tupolev Tu-95 Bear** *(폭격기)* | https://github.com/FGMEMBERS/TU-95 | GPL-2.0 | `tu95.glb` (**883.7 KB**) |
| **Sukhoi Su-25 Frogfoot** *(공격기)* | https://github.com/FGMEMBERS/Su-25 | **GPL-3.0** | `su25.glb` (**1,801.4 KB**) |
| **Sukhoi Su-27 Flanker** | https://github.com/FGMEMBERS/SU-27 | GPL-2.0 | `su27.glb` (**371.5 KB**) |
| **Sukhoi Su-47 Berkut** *(전진익 전투기)* | https://github.com/FGMEMBERS/SU-47 | GPL-2.0 | `su47.glb` (**1,579.4 KB**, 53,194 tris) |
| **Mikoyan MiG-29 Fulcrum** | https://github.com/FGMEMBERS/MiG-29 | GPL-2.0 | `mig29.glb` (**488.2 KB**, 4,155 tris) |
| **Ilyushin Il-2 Shturmovik** *(공격기)* | https://github.com/FGMEMBERS/IL-2 | GPL-2.0 | `il2.glb` (**633.9 KB**, 22,483 tris) |

---

## 3. 사용하지 않았지만 가볍고 쓸만한 대안 소스

### A. 같은 FlightGear (`FGMEMBERS`) 내 대체 모델 · 추천 확장 기체 (GPL-2.0)

현재의 AC3D → GLB 변환 스크립트 패턴을 그대로 활용해 추가할 수 있는 기종들입니다.

- **동일 기종 대체 모델**
  - **SR-71 대체판** *(Gerard Robin 제작, A/B/BigTail 변형 포함)*: https://github.com/FGMEMBERS/SR71-BlackBird
  - **C-130 건쉽 파생형 (AC-130)**: https://github.com/FGMEMBERS/AC130
- **추후 확장 후보 대표 군용기**
  - 현대 전투기 / 정찰기 / 수송기:
    - F-16: https://github.com/FGMEMBERS/f16
    - F-15: https://github.com/FGMEMBERS/F-15
    - F-35B: https://github.com/FGMEMBERS/F-35B
    - F-22A: https://github.com/FGMEMBERS/Lockheed-Martin-FA-22A-Raptor
    - F-14B: https://github.com/FGMEMBERS/f-14b
    - A-10: https://github.com/FGMEMBERS/A-10
    - U-2S: https://github.com/FGMEMBERS/Lockheed-U-2S
    - C-17: https://github.com/FGMEMBERS/C-17
  - 폭격기 / 제2차 세계대전 프롭기:
    - B-1B: https://github.com/FGMEMBERS/B-1B
    - B-2: https://github.com/FGMEMBERS/B-2
    - P-51D: https://github.com/FGMEMBERS/p51d
    - Spitfire: https://github.com/FGMEMBERS/Spitfire
    - Bf 109: https://github.com/FGMEMBERS/bf109

### B. FlightGear 외 오픈 라이선스 3D 소스 (직접 `.glb` / `.obj` 제공)

| 소스 | URL | 라이선스 | 특징 및 장단점 |
|---|---|---|---|
| **NASA Airborne Science 3D** | https://airbornescience.nasa.gov/3d-models | **Public Domain** | NASA 연구용 항공기(ER-2/U-2, C-130, DC-8 등)를 웹 친화적 `.glb`/`.usdz`로 직접 배포. 상업·비상업 제약 없음. |
| **NASA 3D Resources** | https://github.com/nasa/NASA-3D-Resources<br>https://science.nasa.gov/resource/3d-resources/<br>GLB 팩: https://huggingface.co/datasets/codepawl/nasa-3d-glb | **Public Domain** | 항공 실험기·우주선 등 다수(`.obj`/`.glb`). 변환된 웹용 GLB 데이터셋도 활용 가능. |
| **Sketchfab (CC 다운로드 필터)** | https://sketchfab.com/search?features=downloadable&type=models | **CC0 / CC-BY** *(개별 확인)* | 기종 다양성과 현대적 PBR 품질이 뛰어남(`.glb` 즉시 다운로드). 폴리곤 수(모바일 부담) 및 `NC`/`ND` 조항 확인 필요. |
| **Smithsonian 3D (국립항공우주박물관)** | https://3d.si.edu<br>https://sketchfab.com/Smithsonian | **CC0 (Public Domain)** | 실물 박물관 소장기 3D 스캔이라 역사적 고증이 압도적. 원본 스캔이 무겁고 통짜 메시라 경량화(Decimation) 및 파츠 분리 필요. |
| **Poly Pizza** | https://poly.pizza | **CC0 / CC-BY** | 초경량 `.glb` 위주라 모바일·태블릿 성능에 매우 유리. 사실적 군용기보다는 로우폴리 스타일. |
| **OpenGameArt (3D)** | https://opengameart.org/art/3d | **CC0 / CC-BY / GPL** | 가벼운 게임용 3D 항공기 에셋 존재하나 기종 다양성과 디테일 편차가 큰 편. |

---

## 4. 라이선스 및 웹 3D 최적화 요약

- **이중 라이선스 정책 (방식 A)**:
  - **시뮬레이터 코드 (`src/`, `scripts/`, 설정)**: [`MIT License`](../LICENSE) — 3D 에셋을 제외한 코드 단독 자유 사용/수정 허용.
  - **변환 3D 모델 에셋 (`public/models/*.glb`)**: 각 원본 `FGMEMBERS` 패키지의 **GPL-2.0** 또는 **GPL-3.0** (`mig21.glb`, `su25.glb`)을 승계하며 `public/models/CREDITS.md`·`LICENSE-GPL-*.txt`로 원저작자와 라이선스를 명시합니다.
  - **CC0 / Public Domain (`NASA 3D`, `Smithsonian 3D`)**: 상업적 제한 없이 재배포 가능하므로 추후 비-GPL 에셋으로 교체할 경우 대안으로 활용 가능합니다.
- **웹/태블릿 최적화 원칙**:
  1. 애니메이션이 필요 없는 정적 파츠는 재질 단위로 **단일 `StaticAirframe` 메쉬로 병합**해 드로우콜(draw-call)을 기체당 약 16~33개 수준으로 억제합니다.
  2. C-130 프로펠러 4개처럼 반복되는 파츠는 **glTF 2.0 메쉬 인스턴싱**으로 지오메트리 중복을 제거합니다.
  3. 텍스처는 동체 `1024×1024`, 보조 파츠/내부 `512×512`(투명 채널이 없으면 JPEG q=88)로 임베딩해 총 전송량 약 4 MB 내외로 유지합니다.
