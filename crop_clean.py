from PIL import Image

im = Image.open('public/assets/aistudio/image_84ffe386.png')
# Crop the exact logo: x from 30 to 220, y from 10 to 60
logo = im.crop((30, 10, 220, 60))
logo.save('public/casagrande-logo-clean-dark.png')
print('Cropped clean logo, size:', logo.size)
