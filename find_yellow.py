from PIL import Image

card = Image.open('public/user_logo_card.png')
# Find yellow dashes: R > 150, G > 150, B < 80
yellows = []
for y in range(card.height):
    for x in range(card.width):
        r, g, b = card.getpixel((x, y))[:3]
        if r > 150 and g > 150 and b < 80:
            yellows.append((x, y))

if yellows:
    print(f'Yellow dashes count: {len(yellows)}, x=({min(p[0] for p in yellows)}, {max(p[0] for p in yellows)}), y=({min(p[1] for p in yellows)}, {max(p[1] for p in yellows)})')
