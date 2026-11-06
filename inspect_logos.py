from PIL import Image

# 1. Inspect media_1793933781206_22fbe993.png (user screenshot)
user_img = Image.open(r'C:\Users\Administrador\.gemini\antigravity\brain\c05b04e0-a5a1-40a1-946a-5006ab5157d7\.user_uploaded\media_1793933781206_22fbe993.png')
print('User img size:', user_img.size)

# Crop the white card from the user image
# Earlier we found: White badge bbox: x=(48, 224), y=(18, 65), w=176, h=47
card = user_img.crop((48, 18, 225, 66))
card.save('public/user_logo_card.png')

# 2. Inspect casagrande_telemetria_header.png
orig = Image.open('public/casagrande_telemetria_header.png')
print('Orig header size:', orig.size)

print('Success!')
