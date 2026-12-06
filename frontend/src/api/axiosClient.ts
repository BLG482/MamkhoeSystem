import axios from 'axios';

const axiosClient = axios.create({
    baseURL: 'http://localhost:8080/api', // Thay bằng URL Backend của bạn
    headers: {
        'Content-Type': 'application/json',
    },
});

// Interceptor: Trước khi gửi request đi, tự động lấy token từ LocalStorage gắn vào header
axiosClient.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('token'); // Lấy token lúc user đăng nhập
        if (token) {
            config.headers['Authorization'] = `Bearer ${token}`;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Interceptor: Xử lý response từ Backend trả về
axiosClient.interceptors.response.use(
    (response) => {
        return response;
    },
    (error) => {
        // Chỉ logout khi 401 (token hết hạn / không hợp lệ)
        // KHÔNG logout khi 403 (không có quyền) — đó là lỗi phân quyền bình thường
        const isSessionExpired = error.response && error.response.status === 401;
        
        if (isSessionExpired) {
            console.error("Phiên đăng nhập hết hạn. Đang chuyển hướng về trang đăng nhập...");
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            
            // Tránh vòng lặp vô hạn nếu đang ở trang login
            if (window.location.pathname !== '/login') {
                window.location.href = '/login';
            }
        }
        return Promise.reject(error);
    }
);

export default axiosClient;
