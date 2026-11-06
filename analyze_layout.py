from PIL import Image

light_logo = Image.open('public/user_logo_card.png')
# letters "CASAGRANDE" are dark non-white pixels to the right of x=80, y < 35
# road graphic is around y=36 to 45
dark_text_pixels = []
road_pixels = []
for y in range(light_logo.height):
    for x in range(80, light_logo.width):
        r, g, b = light_logo.getpixel((x, y))[:3]
        if r < 180 and g < 180 and b < 180:
            if y < 33:
                dark_text_pixels.append((x, y))
            else:
                road_pixels.append((x, y))

if dark_text_pixels:
    print(f'Text bbox: x=({min(p[0] for p in dark_text_pixels)}, {max(p[0] for p in dark_text_pixels)}), y=({min(p[1] for p in dark_text_pixels)}, {max(p[1] for p in dark_text_pixels)})')
if road_pixels:
    print(f'Road bbox: x=({min(p[0] for p in road_pixels)}, {max(p[0] for p in road_pixels)}), y=({min(p[1] for p in road_pixels)}, {max(p[1] for p in road_pixels)})')
