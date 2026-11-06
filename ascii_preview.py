from PIL import Image

im = Image.open('public/preview_dark_header.png').convert('L')
w, h = 75, 18
im_small = im.resize((w, h))

chars = ' .:-=+*#%@'
for y in range(h):
    row = ''.join(chars[im_small.getpixel((x, y)) * (len(chars)-1) // 255] for x in range(w))
    print(f'{y:2d}: {row}')
