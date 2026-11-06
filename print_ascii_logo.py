from PIL import Image

logo = Image.open('public/casagrande-logo-clean-dark.png').convert('L')
w, h = 60, 20
logo_small = logo.resize((w, h))

chars = ' .:-=+*#%@'
for y in range(h):
    row = ''.join(chars[logo_small.getpixel((x, y)) * (len(chars)-1) // 255] for x in range(w))
    print(f'{y:2d}: {row}')
