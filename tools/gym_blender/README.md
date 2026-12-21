# 산타·순록 Blender 모델

체육관의 산타 16장, 순록 16장, 눈사람 샌드백을 만드는 스크립트다. Blender 5.3에서 확인했다. 캐릭터마다 모델이 하나이고, 체형 1–8은 `GROW` 표의 값, 자세 A·B는 관절 값만 바꾼다. 그래서 단계와 자세가 달라도 같은 인물이다.

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
$B -b --factory-startup -P tools/gym_blender/santa.py -- OUT_DIR 12345678 ab 1 80
$B -b --factory-startup -P tools/gym_blender/reindeer.py -- OUT_DIR 12345678 ab 1 80
$B -b --factory-startup -P tools/gym_blender/props.py -- OUT_DIR
```

뒤의 인자는 체형, 자세, 크기 배율, 샘플 수다. 고칠 때는 `58 a .5 24`처럼 작게 먼저 본다. 두 캐릭터의 캔버스(1216×1344)와 배율이 같아야 체육관에서 키가 맞는다.

한 번에 하나만 돌린다. 여러 개를 같이 돌리면 GPU 메모리가 모자라 그림이 빠진다. 결과 PNG를 `planning/gym/art-source/`에 넣고 `python3 tools/gym_web_art.py`(Pillow 필요)를 돌리면 웹용 그림, 얼굴 그림, 썰매가 만들어진다.
