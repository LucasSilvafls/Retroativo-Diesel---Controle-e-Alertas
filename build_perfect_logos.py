from PIL import Image

src = Image.open('public/logo-cached.png')
w, h = src.size

dark_logo = Image.new('RGBA', (w, h), (0, 0, 0, 0))
light_logo = Image.new('RGBA', (w, h), (0, 0, 0, 0))

for y in range(h):
    for x in range(w):
        r, g, b, a = src.getpixel((x, y))
        if a == 0:
            continue
            
        # Light mode is identical to clean transparent source
        light_logo.putpixel((x, y), (r, g, b, a))
        
        # In dark mode:
        # Check if it's the green ribbon (mostly x < 135, or G strongly dominating)
        is_green = (g > r + 15) and (g > b + 15)
        
        # Check if it's the yellow road dashes
        is_yellow = (r > 130) and (g > 130) and (b < 100)
        
        if is_green or is_yellow:
            dark_logo.putpixel((x, y), (r, g, b, a))
        elif y > 74:
            # Lower bar: asphalt road + white "LOCAÇÕES E TRANSPORTES"
            # It already has white text and dark asphalt, keep it crisp!
            dark_logo.putpixel((x, y), (r, g, b, a))
        else:
            # CASAGRANDE main letters + reflection (y <= 74, x > 120)
            # The letters were dark (r,g,b ~ 20..40).
            # Make them white/silver (250, 252, 255) preserving the antialiasing alpha!
            dark_logo.putpixel((x, y), (250, 252, 255, a))

# Save both
dark_logo.save('public/casagrande-dark.png')
light_logo.save('public/casagrande-light.png')
print('Successfully generated public/casagrande-dark.png and public/casagrande-light.png')
