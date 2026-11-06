from PIL import Image

im = Image.open('public/logo-cached.png')

# Let's inspect rows 75 to 90 across x
# Yellow road dashes vs text "LOCAÇÕES E TRANSPORTES"
for x in range(150, im.width, 20):
    col_pixels = [im.getpixel((x, y)) for y in range(75, 92)]
    print(f'x={x}: y=82 color={im.getpixel((x, 82))}')
