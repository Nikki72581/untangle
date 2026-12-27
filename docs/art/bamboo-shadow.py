# Draws public/art/zen/bamboo-shadow.webp (the same picture as Pour): the soft shadow of bamboo leaves. Only its transparency is used;
# style.css gives it a color for light and dark. Needs numpy and opencv-python-headless.
# python bamboo-shadow.py out.png
import cv2,math,sys,random,numpy as np
W=H=900;SS=2;img=np.zeros((H*SS,W*SS),np.uint8);R=random.Random(3)
def poly(p):cv2.fillPoly(img,[np.round(np.array(p)*SS*16).astype(np.int32)],255,cv2.LINE_AA,4)
def leaf(x,y,l,w,a):
    r=[];s=[]
    for k in range(25):
        t=k/24;q=w*math.sin(math.pi*t**.62)**.9;b=.10*l*t*t;cx,cy=t*l,b
        r.append((cx,cy-q));s.append((cx,cy+q))
    c,d=math.cos(a),math.sin(a);poly([(x+px*c-py*d,y+px*d+py*c) for px,py in r+s[::-1]])
def twig(ps,w):cv2.polylines(img,[np.round(np.array(ps)*SS*16).astype(np.int32)],False,255,int(w*SS),cv2.LINE_AA,4)
D=math.radians
for x0,y0,x1,y1 in((900,60,420,330),(900,300,520,620),(780,0,560,150)):
    twig([(x0,y0),((x0+x1)/2,(y0+y1)/2-18),(x1,y1)],6);base=math.atan2(y1-y0,x1-x0)
    for t in(.30,.62,1.0):
        px,py=x0+(x1-x0)*t,y0+(y1-y0)*t-18*math.sin(math.pi*t)
        for off in(-46,-18,8,36):leaf(px,py,R.uniform(200,300)*(.8+.2*t),R.uniform(13,19),base+D(off+R.uniform(-8,8)))
m=cv2.resize(img,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255
near=cv2.GaussianBlur(m,(0,0),7);far=cv2.GaussianBlur(m,(0,0),20)
t=np.clip((W-np.arange(W))/W,0,1)[None]**1.1;m=(near*(1-t)+far*t)*(1-.35*t)
m*=np.clip(np.minimum(np.arange(W)/60,1)[None]*np.minimum((H-np.arange(H))/60,1)[:,None],0,1)
o=np.zeros((H,W,4),np.uint8);o[...,3]=np.clip(m*255,0,255);cv2.imwrite(sys.argv[1],o)
