# Draws public/art/cabin/maple-shadow.webp (the same picture as Pour): the soft shadow of a maple branch. Only its transparency is used;
# style.css gives it a color for light and dark. Needs numpy and opencv-python-headless.
# python maple-shadow.py out.png
import cv2,math,sys,numpy as np
W,H=900,900;SS=2;img=np.zeros((H*SS,W*SS),np.uint8)
HALF=[(0,-1.0),(.10,-.74),(.24,-.80),(.20,-.50),(.36,-.56),(.47,-.68),(.55,-.56),(.80,-.58),(.72,-.40),(.92,-.26),(.62,-.10),(.66,.02),(.40,.04),(.20,.10),(.24,.26),(.03,.18)]
LEAF=np.array(HALF+[(-x,y) for x,y in reversed(HALF)])
def leaf(x,y,r,turn,squash):
    a=math.radians(turn);p=LEAF*[r*squash,r];p=np.stack([p[:,0]*math.cos(a)-p[:,1]*math.sin(a)+x,p[:,0]*math.sin(a)+p[:,1]*math.cos(a)+y],1)
    cv2.fillPoly(img,[np.round(p*SS*16).astype(np.int32)],255,cv2.LINE_AA,4)
def stem(ps,w):cv2.polylines(img,[np.round(np.array(ps)*SS*16).astype(np.int32)],False,255,int(w*SS),cv2.LINE_AA,4)
stem([(900,40),(740,190),(600,330),(470,440),(330,520),(180,570)],9)
for a,b,r,t,q in(((740,190),(640,110),125,-30,.85),((740,190),(800,330),135,160,.9),((600,330),(470,230),140,-55,.8),((600,330),(650,500),150,170,.95),((470,440),(330,350),130,-70,.75),((470,440),(480,620),145,190,.85),((330,520),(280,690),125,205,.9),((180,570),(110,560),135,-95,.9)):
    stem([a,b],5);leaf(b[0],b[1],r,t,q)
m=cv2.resize(img,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255
# further from the wall towards the tip: softer and fainter
near=cv2.GaussianBlur(m,(0,0),9);far=cv2.GaussianBlur(m,(0,0),24)
t=np.clip((W-np.arange(W))/W,0,1)[None]**1.1;m=(near*(1-t)+far*t)*(1-.35*t)
e=np.minimum(np.minimum(np.arange(W),1e9)/60,1)[None]*np.minimum((H-np.arange(H))/60,1)[:,None];m*=np.clip(e,0,1)
o=np.zeros((H,W,4),np.uint8);o[...,3]=np.clip(m*255,0,255);cv2.imwrite(sys.argv[1],o)
