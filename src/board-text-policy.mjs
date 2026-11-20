// Keep ordinary names intact; reject only control characters and explicit slurs.
export function invalidBoardText(value){
 if(typeof value!=='string')return true;
 if(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value))return true;
 const text=value.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d]/g,'');
 return /씨발|시발새끼|개새끼|병신|좆|엿먹어|fuck|motherfucker/.test(text);
}

// Board writes only: stored legacy authors remain readable.
export const BOARD_NICKNAME_MIN=2,BOARD_NICKNAME_MAX=12;
export const BOARD_NICKNAME_ERROR='별명은 2~12자로 적어 주세요.';
export function validBoardNickname(value){return typeof value==='string'&&value.trim().length>=BOARD_NICKNAME_MIN&&value.trim().length<=BOARD_NICKNAME_MAX;}
