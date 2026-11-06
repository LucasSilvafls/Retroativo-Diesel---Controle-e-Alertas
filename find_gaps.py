from PIL import Image

orig = Image.open('public/casagrande_telemetria_header.png')
bg_r, bg_g, bg_b = 12, 16, 23

# Count non-bg pixels per column x
col_counts = []
for x in range(orig.width):
    count = 0
    for y in range(orig.height):
        r, g, b, a = orig.getpixel((x, y))
        diff = abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b)
        if diff > 30:
            count += 1
    col_counts.append(count)

print('Column non-bg counts for x in [0..320]:')
for i in range(0, 320, 20):
    print(f'x={i:3d}..{i+19:3d}:', col_counts[i:i+20])
