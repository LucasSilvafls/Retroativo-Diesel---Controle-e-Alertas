from PIL import Image

# 1. Dark mode logo crop from original telemetry
dark_logo = Image.open('public/casagrande-logo-clean-dark.png')
print('Dark logo size:', dark_logo.size)

# 2. Light mode / white card logo from user card
light_logo = Image.open('public/user_logo_card.png')
print('Light logo size:', light_logo.size)

# Let's crop just the ribbon from both
# In dark logo, ribbon is x from 0 to 45, y from 0 to 40
dark_ribbon = dark_logo.crop((0, 0, 45, 45))
dark_ribbon.save('public/ribbon_dark.png')

# In light logo, let's find the ribbon bounds
# Ribbon has green pixels: G > 100 and G > R*1.2
non_white_pixels = []
for y in range(light_logo.height):
    for x in range(light_logo.width):
        r, g, b = light_logo.getpixel((x, y))[:3]
        if r < 240 or g < 240 or b < 240:
            non_white_pixels.append((x, y, (r, g, b)))

greens = [p for p in non_white_pixels if p[2][1] > 100 and p[2][1] > p[2][0] * 1.1 and p[2][1] > p[2][2] * 1.1]
print('Light ribbon green pixels count:', len(greens))
if greens:
    gx = [p[0] for p in greens]
    gy = [p[1] for p in greens]
    print(f'Light ribbon bbox: x=({min(gx)}, {max(gx)}), y=({min(gy)}, {max(gy)})')
    light_ribbon = light_logo.crop((min(gx)-2, min(gy)-2, max(gx)+3, max(gy)+3))
    light_ribbon.save('public/ribbon_light.png')

print('Done!')
