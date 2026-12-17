# External 3D Model Credits

All external high-detail `.glb` models in this directory are derived from open-source **FlightGear (FGMEMBERS)** aircraft packages under the **GNU General Public License (GPL-2.0 or GPL-3.0 as noted per aircraft below)** and converted into right-handed glTF 2.0 binaries with crease-angle smooth normals, hinge pivots, compressed textures, and static airframe mesh batching. See `LICENSE-GPL-2.0.txt` and `LICENSE-GPL-3.0.txt` in this folder.

## Source and changes

- [Source downloads by file name](../licenses.html) · [conversion scripts](https://github.com/redjade/airforce-3d/tree/main/scripts)
- Each `sources/<model>.zip` contains the converter inputs, available upstream notices and a `source.json` with the upstream revision and input hashes. The upstream [FGMEMBERS organization](https://github.com/FGMEMBERS) identifies these packages as GPL. Where no version notice was present in the package root, the version below follows the project's existing attribution. Preserve upstream notices when redistributing.
- airforce-3d contributors, 2026-12-13. The GLBs are converted models. Runtime adjustments include rotor centres, paint, boarding steps, stylized interiors and ground wheels. The procedural designs 백호 44, 불새 52 and 흑룡 9 are original game artwork in the source code. Their manufacturer 세종영실 항공우주 is fictional.

## In-game cosmetic variants

The original GLBs and source names below are unchanged. The simulator applies game-specific finishes in `src/models/aircraft/finishes.ts` at runtime. The B-52J concept uses the B-52F mesh with gray paint and revised pod trim. The C-130J concept uses the C130 mesh with six-blade propellers. F-16V and F-15EX concepts use the existing F-16 and F-15 meshes with revised finishes and cockpit displays. The F-80C has a white finish. These variants are artistic interpretations.

## Boeing B-52 (`b52.glb`)
- **Original Model**: FlightGear `B-52F` (`Models/B-52F-002-027e.ac`, `Models/B-52F-02.rgb`)
- **Author**: Lee Elliott (FlightGear community)
- **Source**: https://github.com/FGMEMBERS/B-52F
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_b52_glb.py`

## Lockheed C-130H Hercules (`c130.glb`)
- **Original Model**: FlightGear `C130` (`Models/c130.ac`, `Models/Interior/interior.ac`, `Models/Propellers/propeller.ac`, textures `texture.png`, `interior.png`, `propeller.png`)
- **Author**: Emmanuel Baranger (Helijah) & contributors
- **Source**: https://github.com/FGMEMBERS/C130
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_aircraft_glbs.py` (instanced 4-blade propellers, cargo ramp & control surface pivots)

## Lockheed SR-71A Blackbird (`sr71.glb`)
- **Original Model**: FlightGear `Lockheed-SR71` (`Models/sr71.ac`, `Models/Interior/interior.ac`, textures `texture.png`, `colors.png`)
- **Author**: Emmanuel Baranger (Helijah) & contributors
- **Source**: https://github.com/FGMEMBERS/Lockheed-SR71
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_aircraft_glbs.py` (tandem canopy pivots, movable inlet shock cones, split elevons & rudders)

## Junkers Ju 88A-4 (`ju88.glb`)
- **Original Model**: FlightGear `Ju-88` (`Models/ju88a4.ac`, `Models/ju88-1.png`)
- **Author**: Detlef Faber
- **Source**: https://github.com/FGMEMBERS/Ju-88
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_aircraft_glbs.py` (deduplicated cabin/nose geometry, twin prop pivots, control surfaces)

## Lockheed F-80C Shooting Star (`f80.glb`)
- **Original Model**: FlightGear `F80C` (`Models/f80.ac`, `P80fuse.rgb`, `P80WLT.rgb`, `p80WRT.rgb`, `p80tank.rgb`)
- **Author**: Massimo Taccoli, David Culp
- **Source**: https://github.com/FGMEMBERS/F80C
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_aircraft_glbs.py` (sliding bubble canopy & glass, nose-gear ground alignment, control surfaces)

## North American B-25J Mitchell (`b25.glb`)
- **Original Model**: FlightGear `B-25` (`Models/b25.ac`, `Models/Interior/interior.ac`, `texture.png`, `interior.png`)
- **Author**: Emmanuel Baranger (Helijah) & contributors
- **Source**: https://github.com/FGMEMBERS/B-25
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_aircraft_glbs.py` (B-25J variant mesh filtering, articulated bomb bay doors, twin H-tail rudders, nose-gear ground leveling)

## Boeing B-17G Flying Fortress (`b17.glb`)
- **Original Model**: FlightGear `B-17` (`Models/b17.ac`, `Models/Interior/interior.ac`, `Models/turretnoze.ac`, `Models/turretup.ac`, `Models/turretdown.ac`, `texture.png`, `interior.png`)
- **Author**: Emmanuel Baranger (Helijah) & contributors
- **Source**: https://github.com/FGMEMBERS/B-17
- **License**: GNU General Public License v2.0 (GPL-2.0)
- **Converter**: `scripts/build_aircraft_glbs.py` (integrated chin/dorsal/Sperry ball turrets, 4 propeller pivots, control surfaces, dynamic taildragger pitch pivot)

---

# Friendly Escort Fighters (`scripts/build_combat_glbs.py`)

- **North American P-51D Mustang (`p51d.glb`)** — https://github.com/FGMEMBERS/p51d (`GPL-2.0`)
- **North American F-86F Sabre (`f86.glb`)** — https://github.com/FGMEMBERS/F-86 (`GPL-2.0`)
- **General Dynamics F-16C (`f16.glb`)** — https://github.com/FGMEMBERS/f16 (`GPL-2.0`)
- **McDonnell Douglas F-15C/K (`f15.glb`)** — https://github.com/FGMEMBERS/F-15 (`GPL-2.0`)
- **Lockheed Martin F-22A Raptor (`f22.glb`)** — https://github.com/FGMEMBERS/Lockheed-Martin-FA-22A-Raptor (`GPL-2.0`)
- **Fairchild Republic A-10 Thunderbolt II (`a10.glb`)** — https://github.com/FGMEMBERS/A-10 (`GPL-2.0`)
- **Northrop Grumman B-2 Spirit (`b2.glb`)** — https://github.com/FGMEMBERS/B-2 (`GPL-2.0`)

---

# Enemy AI Squadron Models (`scripts/build_combat_glbs.py`)

| Model | Original Package | Source URL | License |
|---|---|---|---|
| `bf109.glb` | Messerschmitt Bf 109G-14 | https://github.com/FGMEMBERS/bf109 | GPL-2.0 |
| `fw190.glb` | Focke-Wulf Fw 190A-8 | https://github.com/FGMEMBERS/fw190 | GPL-2.0 |
| `a6m2.glb` | Mitsubishi A6M2 Zero | https://github.com/FGMEMBERS/A6M2 | GPL-2.0 |
| `he111.glb` | Heinkel He 111 | https://github.com/FGMEMBERS/Heinkel-He-111 | GPL-2.0 |
| `me262.glb` | Messerschmitt Me 262 | https://github.com/FGMEMBERS/ME-262 | GPL-2.0 |
| `mig15.glb` | Mikoyan-Gurevich MiG-15bis | https://github.com/FGMEMBERS/MiG-15 | GPL-2.0 |
| `mig21.glb` | Mikoyan-Gurevich MiG-21bis | https://github.com/FGMEMBERS/MiG-21bis | **GPL-3.0** |
| `mig31.glb` | Mikoyan MiG-31 Foxhound | https://github.com/FGMEMBERS/mig31-foxhound | GPL-2.0 |
| `tu95.glb` | Tupolev Tu-95 Bear | https://github.com/FGMEMBERS/TU-95 | GPL-2.0 |
| `su25.glb` | Sukhoi Su-25 Frogfoot | https://github.com/FGMEMBERS/Su-25 | **GPL-3.0** |
| `su27.glb` | Sukhoi Su-27 Flanker | https://github.com/FGMEMBERS/SU-27 | GPL-2.0 |
| `su47.glb` | Sukhoi Su-47 Berkut | https://github.com/FGMEMBERS/SU-47 | GPL-2.0 |
| `mig29.glb` | Mikoyan MiG-29 Fulcrum | https://github.com/FGMEMBERS/MiG-29 | GPL-2.0 |
| `il2.glb` | Ilyushin Il-2 Shturmovik | https://github.com/FGMEMBERS/IL-2 | GPL-2.0 |
