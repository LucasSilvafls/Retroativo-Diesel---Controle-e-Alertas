from PIL import Image

im = Image.open('public/logo-cached.png')
# Center pixel was (19, 19, 19, 252) -> THAT IS BLACK (#131313)!
# Let's check non-transparent pixels in the text region
text_colors = []
for y in range(15, 60):
    for x in range(130, 360):
        r, g, b, a = im.getpixel((x, y))
        if a > 100:
            text_colors.append((r, g, b, a))

print('Total visible text pixels:', len(text_colors))
print('Sample text colors:', text_colors[::100])
