import axiosClient from '../api/axiosClient';

const authService = {
    // Gọi POST /api/auth/login
    login: async (data: any) => {
        const response = await axiosClient.post('/auth/login', data);
        
        // Lưu token vào localStorage nếu có
        if (response.data && response.data.jwt) {
            localStorage.setItem('token', response.data.jwt);
            // Lưu thêm thông tin user nếu cần
            if (response.data.user) {
                localStorage.setItem('user', JSON.stringify(response.data.user));
            }
        }
        
        return response.data;
    },
    
    // Đăng xuất
    logout: () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
    },

    // Đăng ký tài khoản mới (dùng khi tạo nhân viên)
    signup: async (data: { fullName: string; email: string; password: string; role?: string }) => {
        const response = await axiosClient.post('/auth/signup', data);
        return response.data;
    }
};

export default authService;
