from PIL import Image

orig_crop = Image.open('public/casagrande-logo-clean-dark.png')
print('Orig crop size:', orig_crop.size)

# Inspect what colors are in the CASAGRANDE letters in orig_crop
# The letters are in y=20 to 35, x=45 to 190
text_pixels = []
for y in range(20, 35):
    for x in range(45, orig_crop.width):
        r, g, b = orig_crop.getpixel((x, y))[:3]
        text_pixels.append((r, g, b))

print('Orig crop text samples:', text_pixels[::40])
print('Max brightness in text:', max(sum(c) for c in text_pixels))
print('Min brightness in text:', min(sum(c) for c in text_pixels))
