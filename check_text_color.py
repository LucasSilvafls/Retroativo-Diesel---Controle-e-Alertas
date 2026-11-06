from PIL import Image

logo = Image.open('public/casagrande-logo-clean-dark.png')
print('Logo size:', logo.size)

# Sample letters area: x around 60 to 180, y around 15 to 30
text_pixels = []
for y in range(15, 30):
    for x in range(60, 180):
        r, g, b = logo.getpixel((x, y))[:3]
        if r > 100 or g > 100 or b > 100:
            text_pixels.append((r, g, b))

print('Total text pixels sampled:', len(text_pixels))
if text_pixels:
    avg_r = sum(p[0] for p in text_pixels) / len(text_pixels)
    avg_g = sum(p[1] for p in text_pixels) / len(text_pixels)
    avg_b = sum(p[2] for p in text_pixels) / len(text_pixels)
    print(f'Average text color: ({avg_r:.1f}, {avg_g:.1f}, {avg_b:.1f})')
    print('Max brightness pixel:', max(text_pixels, key=lambda p: sum(p)))
    print('Sample text pixels:', text_pixels[::50])
