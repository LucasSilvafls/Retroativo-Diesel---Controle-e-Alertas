from PIL import Image

orig = Image.open('public/casagrande_telemetria_header.png')
print('Size:', orig.size)

# Find content bounds where pixel is not the background (12, 16, 23)
bg_r, bg_g, bg_b = 12, 16, 23
non_bg = []
for y in range(orig.height):
    for x in range(orig.width):
        r, g, b, a = orig.getpixel((x, y))
        diff = abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b)
        if diff > 30:
            non_bg.append((x, y))

if non_bg:
    min_x = min(p[0] for p in non_bg)
    max_x = max(p[0] for p in non_bg)
    min_y = min(p[1] for p in non_bg)
    max_y = max(p[1] for p in non_bg)
    print(f'Original brand bbox: x=({min_x}, {max_x}), y=({min_y}, {max_y}), w={max_x - min_x + 1}, h={max_y - min_y + 1}')
    
    # Crop the original brand
    brand = orig.crop((min_x, min_y, max_x + 1, max_y + 1))
    brand.save('public/casagrande_orig_brand_crop.png')
    print('Saved public/casagrande_orig_brand_crop.png')
