from PIL import Image

dark_logo = Image.open('public/casagrande-dark.png')
header_dark = Image.new('RGBA', (dark_logo.width + 40, dark_logo.height + 20), (12, 16, 23, 255))
header_dark.paste(dark_logo, (20, 10), dark_logo)
header_dark.save('public/test_dark_render.png')

# Print ASCII of test_dark_render
gray = header_dark.convert('L').resize((75, 18))
chars = ' .:-=+*#%@'
for y in range(gray.height):
    row = ''.join(chars[gray.getpixel((x, y)) * (len(chars)-1) // 255] for x in range(gray.width))
    print(f'{y:2d}: {row}')
