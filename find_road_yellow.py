from PIL import Image

card = Image.open('public/user_logo_card.png')
road_yellows = [p for p in [(x, y) for y in range(30, card.height) for x in range(card.width)] if card.getpixel(p)[0] > 140 and card.getpixel(p)[1] > 140 and card.getpixel(p)[2] < 90]
if road_yellows:
    print(f'Road yellows: count={len(road_yellows)}, x=({min(p[0] for p in road_yellows)}, {max(p[0] for p in road_yellows)}), y=({min(p[1] for p in road_yellows)}, {max(p[1] for p in road_yellows)})')
