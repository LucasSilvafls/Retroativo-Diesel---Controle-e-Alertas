from PIL import Image

card = Image.open('public/user_logo_card.png')
print('Card size:', card.size)

# Find content inside the card (non-white pixels)
non_white = []
for y in range(card.height):
    for x in range(card.width):
        r, g, b, a = card.getpixel((x, y))
        if r < 240 or g < 240 or b < 240:
            non_white.append((x, y))

if non_white:
    min_x = min(p[0] for p in non_white)
    max_x = max(p[0] for p in non_white)
    min_y = min(p[1] for p in non_white)
    max_y = max(p[1] for p in non_white)
    print(f'Logo inside card bbox: x=({min_x}, {max_x}), y=({min_y}, {max_y}), w={max_x - min_x + 1}, h={max_y - min_y + 1}')
    logo_inner = card.crop((min_x, min_y, max_x + 1, max_y + 1))
    logo_inner.save('public/logo_from_user_card.png')
    print('Saved public/logo_from_user_card.png')
