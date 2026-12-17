export type CinemaRole = 'CUSTOMER' | 'ADMIN';
export type CinemaIdentity =
    | { role: 'CUSTOMER'; id: number }
    | { role: 'ADMIN'; username: string };
export interface AccountRow {
    id: number;
    email: string;
    mat_khau: string;
    ho_ten: string;
    dang_hoat_dong: boolean;
}
export interface CustomerAccount {
    role: 'CUSTOMER';
    id: number;
    email: string;
    displayName: string;
}
export interface AdminAccount {
    role: 'ADMIN';
    username: string;
    displayName: string;
}
export type AccountDto = CustomerAccount | AdminAccount;
export interface AuthDto<T extends AccountDto = AccountDto> {
    accessToken: string;
    tokenType: 'Bearer';
    expiresIn: number;
    user: T;
}
