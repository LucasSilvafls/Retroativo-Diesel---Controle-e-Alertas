from PIL import Image

im = Image.open('public/logo-cached.png')
print('Height:', im.height, 'Width:', im.width)

# Let's inspect rows from 50 to 93
for y in range(50, im.height, 4):
    row_pixels = [im.getpixel((x, y)) for x in range(0, im.width, 10) if im.getpixel((x, y))[3] > 0]
    print(f'y={y}: count={len(row_pixels)}, sample colors={row_pixels[:3]}')
